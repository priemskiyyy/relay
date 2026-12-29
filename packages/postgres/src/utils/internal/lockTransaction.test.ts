import {
  setImmediate as nextTurn,
  setTimeout as wait,
} from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import { sql as text } from "drizzle-orm";
import { drizzle as overPg } from "drizzle-orm/node-postgres";
import { pgTable, text as textColumn } from "drizzle-orm/pg-core";
import { drizzle as openDrizzle } from "drizzle-orm/postgres-js";
import { Pool } from "pg";
import postgresjs from "postgres";
import { createDatabase } from "src/testing/createDatabase.fixture";
import type { DrizzleDatabase } from "src/types/DrizzleDatabase";
import type { PostgresStore } from "src/types/PostgresStore";
import { drizzle } from "src/utils/drizzle";
import { lockTransaction } from "src/utils/internal/lockTransaction";
import { pg } from "src/utils/pg";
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

const REFUSED = {
  status: "rejected",
  reason: {
    message:
      "This transaction is over, so nothing can be read or written in it any more.",
  },
};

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

  // Nothing is thrown, because in a timer that would end the process.
  const answers = await Promise.allSettled(late.map((ask) => ask()));

  expect(answers).toMatchObject(late.map(() => REFUSED));
  expect(answers).toHaveLength(7);
  expect(await list()).toEqual([]);
});

test("Node hears of a late question that a client sends at once, also when nobody waits for it", async () => {
  const insert = "insert into written (text) values ('late')";
  const sent: (() => unknown)[] = [];
  const built: (() => unknown)[] = [];

  await pg({ pool }).transaction(async (tx) => {
    const { query } = tx;

    sent.push(
      () => tx.query(insert),
      () => query(insert),
    );
  });

  await pglite({ db: lite }).transaction(async (tx) => {
    sent.push(
      () => tx.query(insert),
      () => tx.exec(insert),
      () => tx.sql`insert into written (text) values ('late')`,
    );
  });

  // PGlite 0.3.0 has no `listen` yet.
  const listener = lockTransaction({ listen: async () => {} });

  listener.lock();
  sent.push(() => listener.transaction.listen());

  await postgres({ sql }).transaction(async (tx) => {
    sent.push(
      () => tx.savepoint(async () => {}),
      () => tx`select 1`.execute(),
      () => tx`select 1`.forEach(() => {}),
    );
    built.push(() => tx`select 1`);
  });

  await drizzle({ db }).transaction(async (tx) => {
    sent.push(
      () => tx.transaction(async () => {}),
      () => tx.insert(written).values({ text: "late" }).execute(),
    );
    built.push(
      () => tx.insert(written).values({ text: "late" }),
      () => tx.query.written.findMany(),
      () => tx.execute(insert),
    );
  });

  const errors = sent.map((ask) => ask());
  const questions = built.map((ask) => ask());

  // Only a promise that was rejected ends the process when nobody listens to it.
  expect(errors.map((error) => error instanceof Promise)).toEqual(
    sent.map(() => true),
  );
  expect(questions.map((question) => question instanceof Promise)).toEqual(
    built.map(() => false),
  );
  expect(await Promise.allSettled([...errors, ...questions])).toMatchObject(
    [...sent, ...built].map(() => REFUSED),
  );
});

test("over pg, a prepared query of Drizzle is refused after its transaction", async () => {
  const prepared: (() => Promise<unknown>)[] = [];

  await drizzle({ db: overPg({ client: pool }) }).transaction(async (tx) => {
    const insert = tx.insert(written).values({ text: "a" }).prepare("insert_a");

    prepared.push(() => insert.execute());
    await insert.execute();
  });

  for (const ask of prepared) {
    await expect(ask()).rejects.toMatchObject({ cause: REFUSED.reason });
  }

  expect(prepared).toHaveLength(1);
  expect(await list()).toEqual([["a"]]);
});

/** What an app puts around its Drizzle, for example to ask for an isolation level. */
const wrap = <Transaction>(
  below: DrizzleDatabase<Transaction>,
): DrizzleDatabase<Transaction> => ({
  execute: (query) => below.execute(query),
  transaction: (run) => below.transaction(run),
});

test("a Drizzle on one client of a pool goes on after a transaction, also behind an object of the app", async () => {
  const client = await pool.connect();
  const own = overPg({ client });

  for (const one of [own, wrap(own)]) {
    await drizzle({ db: one }).transaction(async (tx) => {
      await tx.insert(written).values({ text: "a" });
    });
  }

  expect(await own.select().from(written)).toEqual([
    { text: "a" },
    { text: "a" },
  ]);
  client.release();
});

test("a transaction of the app goes on after one of the store in it, also behind an object of the app", async () => {
  await overPg({ client: pool }).transaction(async (outer) => {
    for (const one of [outer, wrap(outer)]) {
      await drizzle({ db: one }).transaction(async (tx) => {
        await tx.insert(written).values({ text: "in" });
      });
    }

    await outer.insert(written).values({ text: "after" });
  });

  expect(await list()).toEqual([["in"], ["in"], ["after"]]);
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

/** Its work fails while a question of it still waits for the lock of somebody else. */
const failWhileAsking = <Transaction>(store: PostgresStore<Transaction>) =>
  store.transaction(async (tx) => {
    const asked = store.query("select pg_advisory_xact_lock(1)", [], tx);

    await Promise.race([asked, nextTurn()]);

    throw new Error("The work failed.");
  });

test.each([
  { name: "pg", fail: () => failWhileAsking(pg({ pool })) },
  {
    name: "Drizzle over pg",
    fail: () => failWhileAsking(drizzle({ db: overPg({ client: pool }) })),
  },
])(
  "with $name, a failure is told at once, also while a question still runs",
  async ({ fail }) => {
    const said = await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(1)`;

      const failed = fail().catch((error: unknown) => error);

      return Promise.race([failed, wait(2_000, "It still waits.")]);
    });

    expect(said).toMatchObject({ message: "The work failed." });
  },
);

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
