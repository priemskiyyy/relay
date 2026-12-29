import { once } from "node:events";
import { setImmediate as nextTurn } from "node:timers/promises";
import { drizzle as openDrizzle } from "drizzle-orm/node-postgres";
import { pgTable, text as textColumn } from "drizzle-orm/pg-core";
import type { PoolClient } from "pg";
import { Client, Pool, Query, types } from "pg";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { testDriver } from "src/testing/testDriver.fixture";
import { pg } from "src/utils/pg";
import { afterAll, beforeAll, expect, test } from "vitest";

const { BOOL, INT4, FLOAT8, TEXT } = types.builtins;

const readers = new Map<number, (text: string) => unknown>([
  [BOOL, (text) => text === "t"],
  [INT4, Number.parseFloat],
  [FLOAT8, Number.parseFloat],
  [TEXT, (text) => text],
]);

/** Some clients cannot read every type, so Relay asks only for texts, numbers and booleans. This one refuses all others. */
const strict = {
  getTypeParser: (type: number) =>
    readers.get(type) ??
    (() => {
      throw new Error(`Nobody promised to read the type ${type}.`);
    }),
};

/** The app may not empty a table, and a test does. */
const askAsOwner = (pool: Pool) => async (text: string) => {
  const client = await pool.connect();

  try {
    await client.query("begin");
    await client.query("set local role none");

    const { rows } = await client.query<object>(text);

    await client.query("commit");

    return rows;
  } finally {
    client.release();
  }
};

testDriver({
  runner: { test, beforeAll, afterAll },
  connect: async () => {
    const connectionString = await createDatabase("pg", { rights: "app" });
    const pool = new Pool({ connectionString, max: 20, types: strict });

    return {
      open: () => pg({ pool }),
      ask: askAsOwner(pool),
      write: (client, text) =>
        client.query("insert into written (text) values ($1)", [text]),
      send: (client, text) => client.query(text),
      close: () => pool.end(),
    };
  },
});

test("a pool and its connection are listened to once, however many stores there are", async () => {
  const connectionString = await createDatabase("pg_listeners");
  const pool = new Pool({ connectionString, max: 1 });
  const counts: string[] = [];

  for (let stores = 0; stores < 3; stores += 1) {
    await pg({ pool }).transaction(async (client) => {
      counts.push(
        `${pool.listenerCount("error")}, ${client.listenerCount("error")}`,
      );
    });
  }

  await pool.end();

  expect(new Set(counts).size).toBe(1);
});

test("a connection that is older than the store has a listener while Relay uses it", async () => {
  const connectionString = await createDatabase("pg_older");
  const pool = new Pool({ connectionString, max: 1 });

  await pool.query("select 1");

  const listeners = await pg({ pool }).transaction(async (client) =>
    client.listenerCount("error"),
  );

  await pool.end();

  expect(listeners).toBeGreaterThan(0);
});

test("a connection that the app took itself breaks, and only its transaction fails", async () => {
  const connectionString = await createDatabase("pg_taken");
  const pool = new Pool({ connectionString, max: 1 });
  const other = new Pool({ connectionString, max: 1 });

  pg({ pool });

  const client = await pool.connect();

  await client.query("begin");
  // Node throws an "error" that nobody listens to.
  expect(client.listenerCount("error")).toBeGreaterThan(0);

  await other.query(
    "select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()",
  );
  await expect(client.query("commit")).rejects.toThrow();
  client.release(true);
  await Promise.all([pool.end(), other.end()]);
});

test("a connection that breaks while nobody uses it does not end the process", async () => {
  const connectionString = await createDatabase("pg_idle");
  const pool = new Pool({ connectionString, max: 1 });
  const other = new Pool({ connectionString, max: 1 });
  const store = pg({ pool });
  const broken = Promise.withResolvers<void>();

  await store.now();

  pool.on("remove", () => {
    broken.resolve();
  });

  await other.query(
    "select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()",
  );
  await broken.promise;

  // Node throws an "error" that nobody listens to.
  expect(pool.listenerCount("error")).toBeGreaterThan(0);
  expect(await store.now()).toBeGreaterThan(0);
  await Promise.all([pool.end(), other.end()]);
});

/** A store with one connection, so whoever comes next has that of the one before. */
const openSingle = async (name: string) => {
  const connectionString = await createDatabase(name);
  const pool = new Pool({ connectionString, max: 1 });

  return {
    pool,
    store: pg({ pool }),
    list: async () => {
      const { rows } = await pool.query<{ text: string }>(
        "select text from written order by id",
      );

      return rows.map(({ text }) => text);
    },
  };
};

const LATE = "insert into written (text) values ('late')";

const OVER =
  "This transaction is over, so nothing can be read or written in it any more.";

test("in a transaction, the client does all that it did before", async () => {
  const { pool, store, list } = await openSingle("pg_client");
  const written = pgTable("written", { text: textColumn().notNull() });

  await store.transaction(async (tx) => {
    expect(tx).toBeInstanceOf(Client);

    await tx.query("insert into written (text) values ($1)", ["promise"]);
    await store.query("insert into written (text) values ($1)", ["store"], tx);
    await openDrizzle({ client: tx }).insert(written).values({ text: "orm" });
    await openDrizzle(tx).insert(written).values({ text: "older orm" });

    const called = Promise.withResolvers<unknown>();

    tx.query("insert into written (text) values ('callback')", (error) => {
      called.resolve(error);
    });
    expect(await called.promise).toBeNull();

    // A stream and a cursor are such an object, too.
    await once(
      tx.query(new Query("insert into written (text) values ('object')")),
      "end",
    );
  });

  expect(await list()).toEqual([
    "promise",
    "store",
    "orm",
    "older orm",
    "callback",
    "object",
  ]);
  await pool.end();
});

test("a question that comes too late takes nothing from whoever has the connection now", async () => {
  const { pool, store, list } = await openSingle("pg_late");
  const ended: PoolClient[] = [];

  const failed = store.transaction(async (tx) => {
    ended.push(tx);

    throw new Error("The work failed.");
  });

  await expect(failed).rejects.toThrow("The work failed.");
  await store.transaction(async (tx) => {
    ended.push(tx);
  });

  await store.transaction(async (tx) => {
    await tx.query("insert into written (text) values ('order')");

    for (const late of ended) {
      await expect(late.query(LATE)).rejects.toThrow(OVER);
      await expect(store.query(LATE, [], late)).rejects.toThrow(OVER);
    }

    await tx.query("insert into written (text) values ('invoice')");
  });

  expect(ended).toHaveLength(2);
  expect(await list()).toEqual(["order", "invoice"]);
  await pool.end();
});

test("a callback and a query object hear that they came too late", async () => {
  const { pool, store, list } = await openSingle("pg_hearers");
  const ended: Pick<PoolClient, "query">[] = [];

  await store.transaction(async (tx) => {
    // Somebody may have taken the method out of it before.
    ended.push(tx, { query: tx.query });
  });

  const heard: unknown[] = [];

  for (const late of ended) {
    late.query(LATE, (error) => heard.push(error));

    const config = {
      text: LATE,
      callback: (error: unknown) => heard.push(error),
    };

    expect(late.query(config)).toBeUndefined();

    const object = new Query(LATE);

    // It is given back, and somebody listens to it only then.
    expect(late.query(object)).toBe(object);
    object.on("error", (error) => heard.push(error));
  }

  await nextTurn();

  expect(heard).toMatchObject(
    ended.flatMap(() => Array.from({ length: 3 }, () => ({ message: OVER }))),
  );
  expect(await list()).toEqual([]);
  await pool.end();
});

test("a question that comes while its transaction is saved is refused", async () => {
  const late: PromiseLike<unknown>[] = [];
  const ended: { query: (text: string) => Promise<unknown> }[] = [];
  const asked: string[] = [];

  const query = async (text: string) => {
    asked.push(text);

    if (text === "commit") {
      late.push(...ended.map((tx) => tx.query(LATE)));
      await expect(Promise.all(late)).rejects.toThrow(OVER);
    }

    return { rows: [], command: "" };
  };

  const client = { query, release: () => {} };

  await pg({ pool: { query, connect: async () => client } }).transaction(
    async (tx) => {
      ended.push(tx);
    },
  );

  expect(late).toHaveLength(1);
  expect(asked).toEqual(["begin", "commit"]);
});

test("work that releases its connection saves nothing, and is told why", async () => {
  const { pool, store, list } = await openSingle("pg_release");

  const saved = store.transaction(async (tx) => {
    await tx.query("insert into written (text) values ('order')");
    tx.release();
  });

  await expect(saved).rejects.toThrow("so do not call `release`");
  expect(await list()).toEqual([]);
  await pool.end();
});

test("a connection that breaks in a transaction does not stay in the pool", async () => {
  const { pool, store } = await openSingle("pg_broken");

  const broken = store.transaction((tx) =>
    tx.query("select pg_terminate_backend(pg_backend_pid())"),
  );

  await expect(broken).rejects.toThrow("terminat");
  expect(pool.totalCount).toBe(0);
  expect(await store.waiting()).toEqual([]);
  await pool.end();
});

test("two transactions at the same time end each for itself", async () => {
  const connectionString = await createDatabase("pg_two");
  const pool = new Pool({ connectionString, max: 2 });
  const store = pg({ pool });

  await store.transaction(async (one) => {
    await store.transaction(async (other) => {
      await other.query("insert into written (text) values ('other')");
    });
    await one.query("insert into written (text) values ('one')");
  });

  expect(await store.query("select text from written", [], null)).toEqual([
    { text: "other" },
    { text: "one" },
  ]);
  await pool.end();
});

test("several statements in one question are an error that says so", async () => {
  const { pool, store } = await openSingle("pg_several");

  await expect(store.query("select 1; select 2", [], null)).rejects.toThrow(
    "This text has several statements",
  );
  await pool.end();
});
