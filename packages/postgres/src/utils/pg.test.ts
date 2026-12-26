import { Pool, types } from "pg";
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
