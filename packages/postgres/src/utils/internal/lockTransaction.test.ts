import { setTimeout as wait } from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import { sql as text } from "drizzle-orm";
import { drizzle as overPg } from "drizzle-orm/node-postgres";
import { pgTable, text as textColumn } from "drizzle-orm/pg-core";
import { drizzle as openDrizzle } from "drizzle-orm/postgres-js";
import { Pool } from "pg";
import postgresjs from "postgres";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { drizzle } from "src/utils/drizzle";
import { lockTransaction } from "src/utils/internal/lockTransaction";
import { pglite } from "src/utils/pglite";
import { postgres } from "src/utils/postgres";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

const written = pgTable("written", { text: textColumn().notNull() });
const url = await createDatabase("lock");
const sql = postgresjs(url, { onnotice: () => {} });

// Drizzle changes how its client writes JSON, so it has one of its own.
const below = postgresjs(url);
const db = openDrizzle({ client: below, schema: { written } });

// Whoever comes next has the connection of the one before.
const single = postgresjs(url, { max: 1, onnotice: () => {} });

const pool = new Pool({ connectionString: url });
const lite = new PGlite();

const list = () => sql`select text from written order by id`.values();

beforeAll(() => lite.waitReady);

beforeEach(async () => {
  await sql`truncate written`;
});

afterAll(() =>
  Promise.all([sql.end(), below.end(), single.end(), pool.end(), lite.close()]),
);

test("with postgres.js, a transaction does all that it did before", async () => {
  await postgres({ sql }).transaction(async (tx) => {
    await tx`insert into written ${tx([{ text: "a" }, { text: "b" }], "text")}`;
    await tx`insert into written ${tx({ text: "c" })}`;
    await tx.savepoint(async (inner) => {
      await inner`insert into written (text) values ('d')`;
    });
    await tx.savepoint((inner) => [
      inner`insert into written (text) values ('e')`,
      inner`insert into written (text) values ('f')`,
    ]);
    await expect(
      tx.savepoint(async (inner) => {
        await inner`insert into written (text) values ('lost')`;
        throw new Error("Only this one.");
      }),
    ).rejects.toThrow("Only this one.");
    expect(await tx`select ${tx.json({ e: 1 })} as value`).toEqual([
      { value: { e: 1 } },
    ]);
  });

  expect(await list()).toEqual([["a"], ["b"], ["c"], ["d"], ["e"], ["f"]]);
});

test("with Drizzle, a transaction does all that it did before", async () => {
  const store = drizzle({ db });

  await store.transaction(async (tx) => {
    await tx.insert(written).values([{ text: "a" }, { text: "b" }]);
    await tx.transaction((inner) =>
      inner.update(written).set({ text: text`upper(${written.text})` }),
    );
    expect(await tx.query.written.findMany()).toHaveLength(2);
    expect(await tx.$count(written)).toBe(2);
  });

  await expect(
    store.transaction(async (tx) => {
      await tx.delete(written);
      tx.rollback();
    }),
  ).rejects.toThrow("Rollback");

  expect(await list()).toEqual([["A"], ["B"]]);
});

test("with PGlite, a transaction does all that it did before", async () => {
  const store = pglite({ db: lite });

  await store.transaction(async (tx) => {
    await tx.exec("create table written (text text)");
    await tx.sql`insert into written values (${"a"})`;
    expect(tx.closed).toBe(false);
  });

  await expect(
    store.transaction(async (tx) => {
      await tx.sql`delete from written`;
      await tx.rollback();
    }),
  ).rejects.toThrow();

  expect((await lite.query("select * from written")).rows).toEqual([
    { text: "a" },
  ]);
});

test("nobody asks a transaction anything after its end, nor one inside of it", async () => {
  const late: (() => unknown)[] = [];

  await postgres({ sql }).transaction(async (tx) => {
    await tx.savepoint(async (inner) => {
      late.push(() => inner`insert into written (text) values ('late')`);
    });

    const unsafe = tx.unsafe.bind(tx);

    late.push(
      () => tx`insert into written (text) values ('late')`,
      () => tx.unsafe("insert into written (text) values ('late')"),
      () => unsafe("insert into written (text) values ('late')"),
      () => tx.savepoint(async () => {}),
    );
  });

  await drizzle({ db }).transaction(async (tx) => {
    await tx.transaction(async (inner) => {
      late.push(() => inner.insert(written).values({ text: "late" }));
    });
    late.push(() => tx.insert(written).values({ text: "late" }));
  });

  // Nothing is thrown before somebody waits for it. In a timer that would end the process.
  const answers = late.map((ask) => ask());

  for (const answer of answers) {
    await expect(Promise.resolve(answer)).rejects.toThrow(
      "This transaction is over",
    );
  }

  expect(answers).toHaveLength(7);
  expect(await list()).toEqual([]);
});

test("over pg, a query of Drizzle that was built in a transaction that was given up saves nothing", async () => {
  const late: PromiseLike<unknown>[] = [];

  const saved = drizzle({ db: overPg({ client: pool }) }).transaction(
    async (tx) => {
      late.push(tx.insert(written).values({ text: "late" }));

      throw new Error("It took too long.");
    },
  );

  await expect(saved).rejects.toThrow("It took too long.");
  await Promise.allSettled(late);
  expect(await list()).toEqual([]);
});

/** A part of a transaction that goes on when its transaction was given up. */
type Late = { until: Promise<void>; parts: Promise<unknown>[] };

test.each([
  {
    name: "postgres.js",
    giveUp: ({ until, parts }: Late) =>
      postgres({ sql: single }).transaction(async (tx) => {
        parts.push(
          tx.savepoint(async (inner) => {
            await until;
            await inner`insert into written (text) values ('late')`;
          }),
        );
        await tx`select 1`;

        throw new Error("It took too long.");
      }),
  },
  {
    name: "Drizzle",
    giveUp: ({ until, parts }: Late) =>
      drizzle({ db: openDrizzle({ client: single }) }).transaction(
        async (tx) => {
          parts.push(
            tx.transaction(async (inner) => {
              await until;
              await inner.insert(written).values({ text: "late" });
            }),
          );
          await tx.execute(text`select 1`);

          throw new Error("It took too long.");
        },
      ),
  },
])(
  "with $name, a part that goes on takes nothing from whoever has the connection now",
  async ({ giveUp }) => {
    const until = Promise.withResolvers<void>();
    const parts: Promise<unknown>[] = [];

    await expect(giveUp({ until: until.promise, parts })).rejects.toThrow(
      "It took too long.",
    );

    await single.begin(async (tx) => {
      await tx`insert into written (text) values ('order')`;
      await tx.savepoint(async (inner) => {
        await inner`insert into written (text) values ('invoice')`;
        until.resolve();
        await expect(Promise.all(parts)).rejects.toThrow(
          "This transaction is over",
        );
      });
    });

    expect(await list()).toEqual([["order"], ["invoice"]]);
  },
);

test("a client hears nothing of a part that ends after its transaction", async () => {
  const asked: string[] = [];
  const until = Promise.withResolvers<void>();

  // Like postgres.js 3, which asks this whoever has the connection by then.
  const { transaction, lock } = lockTransaction({
    savepoint: async (work: (inner: object) => Promise<void>) => {
      try {
        await work({});
        asked.push("release");
      } catch (error) {
        asked.push("rollback to");
        throw error;
      }
    },
  });

  const parts = [
    transaction.savepoint(() => until.promise),
    transaction.savepoint(async () => {
      await until.promise;
      throw new Error("Only this one.");
    }),
  ];

  lock();
  until.resolve();

  for (const part of parts) {
    await expect(part).rejects.toThrow("This transaction is over");
  }

  expect(asked).toEqual([]);
});

test("a part that goes on after another one has failed does not end the process", async () => {
  const until = Promise.withResolvers<void>();
  const unheard: unknown[] = [];

  const listen = (error: unknown) => {
    unheard.push(error);
  };

  process.on("unhandledRejection", listen);

  const saved = postgres({ sql }).transaction(async (tx) => {
    const first = tx.savepoint(async () => {
      throw new Error("The first part.");
    });

    const second = tx.savepoint(() => until.promise);

    await first;
    await second;
  });

  await expect(saved).rejects.toThrow("The first part.");
  until.resolve();

  // By then Node has told of every error that nobody hears.
  await wait(20);
  process.off("unhandledRejection", listen);
  expect(unheard).toEqual([]);
});

test("a transaction that does not wait for a part of it saves nothing", async () => {
  const until = Promise.withResolvers<void>();
  const parts: Promise<unknown>[] = [];

  const saved = postgres({ sql }).transaction(async (tx) => {
    await tx`insert into written (text) values ('order')`;
    parts.push(
      tx.savepoint(async (inner) => {
        await until.promise;
        await inner`insert into written (text) values ('invoice')`;
      }),
    );
  });

  await expect(saved).rejects.toThrow("was still at work");
  until.resolve();
  await expect(Promise.all(parts)).rejects.toThrow("This transaction is over");
  expect(await list()).toEqual([]);
});
