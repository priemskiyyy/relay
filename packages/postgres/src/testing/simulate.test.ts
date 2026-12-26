import { setTimeout as wait } from "node:timers/promises";
import { job, Relay } from "@priemskiyyy/relay";
import type { WorkOf } from "@priemskiyyy/relay";
import { simulate } from "@priemskiyyy/relay/testing";
import { eq, exists } from "drizzle-orm";
import { drizzle as drizzleOrm } from "drizzle-orm/node-postgres";
import { pgTable, text } from "drizzle-orm/pg-core";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import type { PoolClient } from "pg";
import postgresjs from "postgres";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { drizzle } from "src/utils/drizzle";
import { pg } from "src/utils/pg";
import { postgres } from "src/utils/postgres";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";
import { z } from "zod";

const input = z.object({ id: z.string() });
const none: { tx: "none" } = { tx: "none" };

const jobs = {
  first: job({ input, retry: { times: 5 } }),
  second: job({ input, retry: { times: 5 } }),
};

const connectionString = await createDatabase("simulate");
const sql = postgresjs(connectionString, { max: 5, onnotice: () => {} });
// As few as a small app has, so that one which nobody gives back is missed.
const pool = new Pool({ connectionString, max: 3 });
const byPostgres = new Relay({ store: postgres({ sql }), jobs });
const byPg = new Relay({ store: pg({ pool }), jobs });

beforeAll(async () => {
  await sql`create table rows (id text primary key, state text not null)`;
});

beforeEach(async () => {
  await sql`truncate rows`;
});

afterAll(async () => {
  await Promise.all([sql.end(), pool.end()]);
});

const readRows = async () => Array.from(await sql`select * from rows`);

const readOpen = async () => {
  const open = await sql<{ query: string }[]>`
    select query from pg_stat_activity
    where datname = current_database() and state like 'idle in transaction%'
  `;

  return open.map(({ query }) => query);
};

const createMailbox = () => {
  const sent = new Set<string>();

  return {
    sent,
    send: async (id: string) => {
      sent.add(id);
    },
  };
};

const act = async ({
  jobs: { first },
}: {
  jobs: { first: typeof byPostgres.jobs.first };
}) => {
  await sql`truncate rows`;
  await first({ id: "o1" }, none);
};

test("a worker that dies in a transaction of its own leaves no lock", async () => {
  const app = simulate(byPostgres, {
    tx: "real",
    world: () => ({ mail: createMailbox() }),
    work: ({ mail }): WorkOf<typeof byPostgres> => ({
      first: async ({ id }) => {
        await sql.begin(async (tx) => {
          await tx`insert into rows values (${id}, 'sent') on conflict do nothing`;
          await mail.send(id);
        });
      },
      second: async () => {},
    }),
  });

  await app.attack({
    act,
    check: async ({ world: { mail } }) => {
      expect(await readRows()).toEqual([{ id: "o1", state: "sent" }]);
      expect([...mail.sent]).toEqual(["o1"]);
      expect(await readOpen()).toEqual([]);
    },
  });
});

test("a worker that dies gives back its connections", async () => {
  const app = simulate(byPg, {
    tx: "real",
    world: () => ({ mail: createMailbox() }),
    work: ({ mail }): WorkOf<typeof byPg> => ({
      first: async ({ id }) => {
        const client = await pool.connect();

        try {
          await client.query(
            "insert into rows values ($1, 'new') on conflict do nothing",
            [id],
          );
          await mail.send(id);
        } finally {
          client.release();
        }
      },
      second: async () => {},
    }),
  });

  await app.attack({
    act: async ({ jobs: { first } }) => {
      await sql`truncate rows`;
      await first({ id: "o1" }, none);
    },
    check: ({ world: { mail } }) => expect([...mail.sent]).toEqual(["o1"]),
  });

  expect(pool.waitingCount).toBe(0);
  expect(pool.idleCount).toBe(pool.totalCount);
});

test("a handler that says what went wrong, in a transaction of a service, saves nothing after its death", async () => {
  const app = simulate(byPostgres, {
    tx: "real",
    world: () => ({
      db: { begin: sql.begin.bind(sql) },
      mail: createMailbox(),
    }),
    work: ({ db, mail }): WorkOf<typeof byPostgres> => ({
      first: async ({ id }) => {
        await db.begin(async (tx) => {
          await tx`insert into rows values (${id}, 'new') on conflict do nothing`;

          const [row] = await tx`select state from rows where id = ${id}`;

          if (row?.state !== "new") {
            return;
          }

          try {
            await mail.send(id);
          } catch (error) {
            await tx`update rows set state = ${String(error)} where id = ${id}`;

            return;
          }

          await tx`update rows set state = 'sent' where id = ${id}`;
        });
      },
      second: async () => {},
    }),
  });

  await app.attack({
    act,
    check: async () => {
      const [row] = await readRows();

      expect([
        "sent",
        "Error: mail.send is down",
        "Error: mail.send timed out",
      ]).toContain(row?.state);
    },
  });
});

test("a connection that was in `finish` before is one like any other", async () => {
  const app = simulate(byPg, {
    tx: "real",
    world: (calls) => ({
      calls,
      db: {
        write: async (client: PoolClient, id: string) => {
          await client.query("insert into rows values ($1, 'new')", [id]);
        },
      },
    }),
    work: ({ calls, db }): WorkOf<typeof byPg> => ({
      first: ({ id }, { finish }) =>
        finish(async (tx) => {
          await calls.second({ id }, { tx });
        }),
      // Two rows that belong together, and no transaction.
      second: async () => {
        const client = await pool.connect();

        try {
          await db.write(client, "left");
          await db.write(client, "right");
        } finally {
          client.release();
        }
      },
    }),
  });

  const attack = app.attack({
    act: async ({ jobs: { first } }) => {
      await sql`truncate rows`;
      await first({ id: "o1" }, none);
    },
    check: async () => expect(await readRows()).toHaveLength(2),
  });

  await expect(attack).rejects.toThrow("to have a length of 2 but got 1");
});

const rows = pgTable("rows", {
  id: text().primaryKey(),
  state: text().notNull(),
});

test("the client of Drizzle may stand in the world, and each of its queries is a step", async () => {
  const db = drizzleOrm({ client: pool });
  const relay = new Relay({ store: drizzle({ db }), jobs });

  const start = (
    first: (services: { db: typeof db }) => WorkOf<typeof relay>["first"],
  ) =>
    simulate(relay, {
      tx: "real",
      world: () => ({ db }),
      work: (services) => ({ first: first(services), second: async () => {} }),
    });

  const attack = async (app: ReturnType<typeof start>) =>
    app.attack({
      act: async ({ jobs: { first } }) => {
        await sql`truncate rows`;
        await first({ id: "o1" }, none);
      },
      check: async () => expect(await readRows()).toHaveLength(2),
    });

  const good = start(({ db: mine }) => async ({ id }, { finish }) => {
    const found = await mine
      .select()
      .from(rows)
      .where(eq(rows.id, id))
      .limit(1);

    expect(found).toEqual([]);

    await finish((tx) =>
      tx.insert(rows).values([
        { id, state: "left" },
        { id: `${id} too`, state: "right" },
      ]),
    );
  });

  await attack(good);

  const bad = start(({ db: mine }) => async ({ id }) => {
    await mine.insert(rows).values({ id, state: "left" });
    await mine.insert(rows).values({ id: `${id} too`, state: "right" });
  });

  await expect(attack(bad)).rejects.toThrowErrorMatchingInlineSnapshot(`
    [Error: expected [ { id: 'o1', state: 'left' } ] to have a length of 2 but got 1

      1. db.insert.values(), but its answer is lost
      2. "waiting" is saved
      3. db.insert.values() throws "Failed query: insert into "rows" ("id", "state") values ($1, $2)
    params: o1,left"
      4. "waiting" is saved
      5. db.insert.values() throws "Failed query: insert into "rows" ("id", "state") values ($1, $2)
    params: o1,left"
      6. "waiting" is saved
      7. db.insert.values() throws "Failed query: insert into "rows" ("id", "state") values ($1, $2)
    params: o1,left"
      8. "waiting" is saved
      9. db.insert.values() throws "Failed query: insert into "rows" ("id", "state") values ($1, $2)
    params: o1,left"
      10. "waiting" is saved
      11. db.insert.values() throws "Failed query: insert into "rows" ("id", "state") values ($1, $2)
    params: o1,left"
      12. "stopped" is saved]
  `);
});

test("the client of postgres.js may stand in the world, with one piece of SQL in another", async () => {
  const app = simulate(byPostgres, {
    tx: "real",
    world: () => ({ db: sql }),
    work: ({ db }): WorkOf<typeof byPostgres> => ({
      first: async ({ id }) => {
        const which = db`where id = ${id}`;
        const found = await db`select id from rows ${which}`;

        expect(found.length).toBeLessThan(2);

        await db`insert into rows values (${id}, 'left')`;
        await db`insert into rows values (${`${id} too`}, 'right')`;
      },
      second: async () => {},
    }),
  });

  await expect(
    app.attack({
      act,
      check: async () => expect(await readRows()).toHaveLength(2),
    }),
  ).rejects.toThrowErrorMatchingInlineSnapshot(`
    [Error: expected [ { id: 'o1', state: 'left' } ] to have a length of 2 but got 1

      1. db()
      2. db(), but its answer is lost
      3. "waiting" is saved
      4. db()
      5. db() throws "duplicate key value violates unique constraint "rows_pkey""
      6. "waiting" is saved
      7. db()
      8. db() throws "duplicate key value violates unique constraint "rows_pkey""
      9. "waiting" is saved
      10. db()
      11. db() throws "duplicate key value violates unique constraint "rows_pkey""
      12. "waiting" is saved
      13. db()
      14. db() throws "duplicate key value violates unique constraint "rows_pkey""
      15. "waiting" is saved
      16. db()
      17. db() throws "duplicate key value violates unique constraint "rows_pkey""
      18. "stopped" is saved]
  `);
});

test("two jobs that take the same two things do not wait for each other", async () => {
  const both = {
    first: job({ input }),
    second: job({ input, unique: { by: ({ id }) => id, until: "done" } }),
  };

  const relay = new Relay({ store: postgres({ sql }), jobs: both });

  const app = simulate(relay, {
    tx: "real",
    world: (calls) => ({ calls }),
    work: ({ calls }): WorkOf<typeof relay> => ({
      first: ({ id }, { finish }) =>
        finish(async (tx) => {
          const order = async () => {
            await calls.second({ id: "one" }, { tx });
          };

          const write = async () => {
            await tx`insert into rows values ('one', 'new') on conflict (id) do update set state = 'again'`;
          };

          const steps = id === "a" ? [order, write] : [write, order];

          for (const step of steps) {
            await step();
            // Long enough for the other one to take its first.
            await wait(50);
          }
        }),
      second: async () => {},
    }),
  });

  await app.jobs.first.many([{ id: "a" }, { id: "b" }], none);

  await app.run();

  expect(await readRows()).toEqual([{ id: "one", state: "again" }]);
}, 5_000);

/** What a handler may do with a client that stands in the world itself, attacked at every step. Answers with the steps of the story in which nothing goes wrong. */
const attackClient = async <Client extends object>(
  client: Client,
  work: (db: Client, id: string) => Promise<unknown>,
) => {
  const app = simulate(byPostgres, {
    tx: "real",
    world: () => ({ db: client }),
    work: ({ db }): WorkOf<typeof byPostgres> => ({
      first: async ({ id }) => {
        await work(db, id);
      },
      second: async () => {},
    }),
  });

  await app.attack({
    act,
    check: async () => expect(await readRows()).toHaveLength(1),
  });

  const told = app.attack({
    troubles: 0,
    act,
    check: () => {
      throw new Error("the story");
    },
  });

  return told.then(
    () => [],
    (error: unknown) => String(error).split(/\n\s*/).slice(1, -1),
  );
};

test("Drizzle: one query in another, and a transaction", async () => {
  const db = drizzleOrm({ client: pool });

  const steps = await attackClient(db, async (mine, id) => {
    const same = mine.select().from(rows).where(eq(rows.id, id));
    const news = mine.$with("news").as(mine.select().from(rows));

    await mine.select({ id: rows.id }).from(rows).where(exists(same));
    await mine.with(news).select().from(news);

    await mine.transaction(async (tx) => {
      await tx.insert(rows).values({ id, state: "new" }).onConflictDoNothing();
      await tx.update(rows).set({ state: "sent" }).where(eq(rows.id, id));
    });
  });

  expect(steps).toEqual([
    "1. db.select.from.where()",
    "2. db.with.select.from()",
    "3. db.transaction",
  ]);
});

test("Kysely: one query in another, and a transaction", async () => {
  const db = new Kysely<{ rows: { id: string; state: string } }>({
    dialect: new PostgresDialect({ pool }),
  });

  const steps = await attackClient(db, async (mine, id) => {
    const same = mine.selectFrom("rows").select("id").where("id", "=", id);

    await mine
      .selectFrom("rows")
      .selectAll()
      .where("id", "in", same)
      .executeTakeFirst();

    await mine.transaction().execute(async (tx) => {
      await tx
        .insertInto("rows")
        .values({ id, state: "new" })
        .onConflict((conflict) => conflict.doNothing())
        .execute();
    });
  });

  expect(steps).toEqual([
    "1. db.selectFrom.selectAll.where.executeTakeFirst",
    "2. db.transaction.execute",
  ]);
});

test("pg: a pool", async () => {
  const steps = await attackClient(pool, async (mine, id) => {
    const { rows: found } = await mine.query("select id from rows");

    expect(found.length).toBeLessThan(2);

    await mine.query(
      "insert into rows values ($1, 'new') on conflict do nothing",
      [id],
    );
  });

  expect(steps).toEqual(["1. db.query", "2. db.query"]);
});

const createOutbox = () => {
  const sent: string[] = [];

  return {
    sent,
    send: async (id: string) => {
      if (!sent.includes(id)) {
        sent.push(id);
      }
    },
  };
};

/** Attacks one job whose client stands in the world, and that takes a connection by hand. */
const attackByHand = async <Client extends object>(
  client: Client,
  first: (world: {
    db: Client;
    send: (id: string) => Promise<void>;
  }) => WorkOf<typeof byPostgres>["first"],
  { troubles = 2 }: { troubles?: number } = {},
) => {
  const app = simulate(byPostgres, {
    tx: "real",
    world: () => ({ db: client, ...createOutbox() }),
    work: (world): WorkOf<typeof byPostgres> => ({
      first: first(world),
      second: async () => {},
    }),
  });

  await app.attack({
    troubles,
    act,
    check: async ({ world: { sent } }) => {
      expect(await readRows()).toEqual([{ id: "o1", state: "sent" }]);
      expect(sent).toEqual(["o1"]);
      expect(await readOpen()).toEqual([]);
    },
  });
};

test("a connection that was taken by hand can be given back, also by a dead worker: pg", async () => {
  await attackByHand(pool, ({ db, send }) => async ({ id }) => {
    const client = await db.connect();

    try {
      await client.query("begin");
      await client.query(
        "insert into rows values ($1, 'sent') on conflict do nothing",
        [id],
      );
      await send(id);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");

      throw error;
    } finally {
      client.release();
    }
  });

  expect(pool.waitingCount).toBe(0);
  expect(pool.idleCount).toBe(pool.totalCount);
});

test("a connection that was taken by hand can be given back, also by a dead worker: postgres.js", async () => {
  await attackByHand(sql, ({ db, send }) => async ({ id }) => {
    const mine = await db.reserve();

    try {
      await mine`begin`;
      await mine`insert into rows values (${id}, 'sent') on conflict do nothing`;
      await send(id);
      await mine`commit`;
    } catch (error) {
      await mine`rollback`;

      throw error;
    } finally {
      mine.release();
    }
  });
});

test("a transaction that is ended by hand can be, also by a dead worker: Kysely", async () => {
  const kysely = new Kysely<{ rows: { id: string; state: string } }>({
    dialect: new PostgresDialect({ pool }),
  });

  await attackByHand(kysely, ({ db, send }) => async ({ id }) => {
    const tx = await db.startTransaction().execute();

    try {
      await tx
        .insertInto("rows")
        .values({ id, state: "sent" })
        .onConflict((conflict) => conflict.doNothing())
        .execute();
      await send(id);
      await tx.commit().execute();
    } catch (error) {
      await tx.rollback().execute();

      throw error;
    }
  });

  expect(pool.waitingCount).toBe(0);
  expect(pool.idleCount).toBe(pool.totalCount);
});

test("what a dead worker logs on its way out does not keep it from its rollback", async () => {
  const unsaid: unknown[] = [];

  const kysely = new Kysely<{ rows: { id: string; state: string } }>({
    dialect: new PostgresDialect({ pool }),
  });

  await attackByHand(kysely, ({ db, send }) => async ({ id }) => {
    const client = await pool.connect();

    try {
      await client.query("begin");

      const { rowCount } = await client.query("select from rows");

      if (rowCount === 0) {
        await client.query("insert into rows values ($1, 'sent')", [id]);
        await send(id);
      }

      await client.query("commit");
    } catch (error) {
      await db
        .deleteFrom("rows")
        .where("id", "=", "nobody")
        .execute()
        .catch((failed: unknown) => {
          // A line of a log is not worth more than the rollback.
          unsaid.push(failed);
        });
      await client.query("rollback");

      throw error;
    } finally {
      client.release();
    }
  });

  expect(unsaid).not.toEqual([]);
});

test("a handler that tries again by itself, with longer and longer pauses, is over with its worker", async () => {
  const heard: unknown[] = [];
  const begun = performance.now();

  await attackByHand(
    pool,
    ({ db, send }) =>
      async ({ id }) => {
        await db.query(
          "insert into rows values ($1, 'sent') on conflict do nothing",
          [id],
        );

        for (const pause of [100, 12_000, 12_000]) {
          try {
            await send(id);

            return;
          } catch (error) {
            heard.push(error);
            await wait(pause);
          }
        }
      },
    { troubles: 1 },
  );

  expect(heard).not.toEqual([]);
  expect(performance.now() - begun).toBeLessThan(5_000);
});

describe("what a dead worker commits by hand is not saved", () => {
  const createMails = () => {
    const mails: string[] = [];

    return {
      mails,
      send: async (id: string) => {
        mails.push(id);
      },
    };
  };

  /** A handler that sends a mail twice when it dies after the first one. It catches what went wrong, so only a real death shows it. */
  const attackUnsure = (
    first: (
      send: (id: string) => Promise<void>,
      db: { pool: Pool; sql: typeof sql },
    ) => WorkOf<typeof byPostgres>["first"],
  ) => {
    const app = simulate(byPostgres, {
      tx: "real",
      world: () => ({ pool, sql, ...createMails() }),
      work: ({ send, ...db }): WorkOf<typeof byPostgres> => ({
        first: first(send, db),
        second: async () => {},
      }),
    });

    return app.attack({
      troubles: 1,
      act,
      check: ({ world: { mails } }) => expect(mails.length).toBeLessThan(2),
    });
  };

  test("pg", async () => {
    const told = attackUnsure((send, db) => async ({ id }) => {
      const client = await db.pool.connect();

      try {
        await client.query("begin");

        const { rows: found } = await client.query("select from rows");

        if (found.length === 0) {
          await client.query("insert into rows values ($1, 'new')", [id]);

          try {
            await send(id);
          } catch (error) {
            await client.query("update rows set state = $1", [String(error)]);
          }
        }

        await client.query({ text: "COMMIT" });
      } catch (error) {
        await client.query("rollback");

        throw error;
      } finally {
        client.release();
      }
    });

    await expect(told).rejects.toThrow("send, and the worker dies");
    expect(pool.idleCount).toBe(pool.totalCount);
  });

  test("postgres.js", async () => {
    const told = attackUnsure((send, db) => async ({ id }) => {
      const mine = await db.sql.reserve();

      try {
        await mine`begin`;

        const found = await mine`select from rows`;

        if (found.length === 0) {
          await mine`insert into rows values (${id}, 'new')`;

          try {
            await send(id);
          } catch (error) {
            await mine`update rows set state = ${String(error)}`;
          }
        }

        await mine`commit`;
      } catch (error) {
        await mine`rollback`;

        throw error;
      } finally {
        mine.release();
      }
    });

    await expect(told).rejects.toThrow("send, and the worker dies");
  });

  test("Kysely", async () => {
    const heard: unknown[] = [];

    const kysely = new Kysely<{ rows: { id: string; state: string } }>({
      dialect: new PostgresDialect({ pool }),
    });

    const app = simulate(byPostgres, {
      tx: "real",
      world: () => ({ db: kysely, ...createMails() }),
      work: ({ send, db }): WorkOf<typeof byPostgres> => ({
        first: async ({ id }) => {
          const tx = await db.startTransaction().execute();

          try {
            const found = await tx.selectFrom("rows").select("id").execute();

            if (found.length === 0) {
              await tx
                .insertInto("rows")
                .values({ id, state: "new" })
                .execute();
              await send(id).catch((error: unknown) => {
                heard.push(error);
              });
            }

            await tx.commit().execute();
          } catch (error) {
            await tx.rollback().execute();

            throw error;
          }
        },
        second: async () => {},
      }),
    });

    const told = app.attack({
      troubles: 1,
      act,
      check: ({ world: { mails } }) => expect(mails.length).toBeLessThan(2),
    });

    await expect(told).rejects.toThrow("send, and the worker dies");
    expect(heard).not.toEqual([]);
    expect(pool.idleCount).toBe(pool.totalCount);
  });
});

test("`act` may write the row that a slow worker holds", async () => {
  const app = simulate(byPostgres, {
    tx: "real",
    world: createOutbox,
    work: ({ send }): WorkOf<typeof byPostgres> => ({
      first: async ({ id }) => {
        await sql.begin(async (tx) => {
          await tx`update rows set state = 'sent' where id = ${id}`;
          await send(id);
        });
      },
      second: async () => {},
    }),
  });

  await app.attack({
    troubles: 1,
    act: async ({ jobs: { first }, run }) => {
      await sql`truncate rows`;
      await sql`insert into rows values ('o1', 'new')`;
      await first({ id: "o1" }, none);
      await run();
      await sql`update rows set state = 'read'`;
    },
    check: ({ world: { sent } }) => expect(sent).toEqual(["o1"]),
  });
});
