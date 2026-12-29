import { Socket } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { job, Relay } from "@priemskiyyy/relay";
import type { RelayStore } from "@priemskiyyy/relay";
import { schema } from "@priemskiyyy/relay-postgres";
import type { PostgresStore } from "@priemskiyyy/relay-postgres";
import { drizzle } from "@priemskiyyy/relay-postgres/drizzle";
import { kysely } from "@priemskiyyy/relay-postgres/kysely";
import { pg } from "@priemskiyyy/relay-postgres/pg";
import { pglite } from "@priemskiyyy/relay-postgres/pglite";
import { drizzle as connect } from "drizzle-orm/node-postgres";
import { pgTable, text } from "drizzle-orm/pg-core";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";

const order = { id: "o1" };
const sockets: Socket[] = [];

const pool = new Pool({
  connectionString: await createDatabase("clients"),
  stream: () => {
    const socket = new Socket();

    sockets.push(socket);

    return socket;
  },
});

const reported: Error[] = [];

const report = (error: Error) => {
  reported.push(error);
};

pool.on("error", report);
pool.on("connect", (client) => client.on("error", report));

const start = <Transaction>(store: RelayStore<Transaction>) =>
  new Relay({
    store,
    jobs: { ship: job({ input: z.object({ order: z.string() }) }) },
  });

const expectOne = async (relay: { orphans: () => Promise<unknown> }) => {
  const { rows } = await pool.query("select task from jobs");

  expect(rows).toEqual([{ task: "ship" }]);
  expect(await relay.orphans()).toEqual([]);
  await pool.query("truncate jobs, orders");
};

const createStock = <Transaction>(store: PostgresStore<Transaction>) => ({
  take: async (item: string, { tx }: { tx: Transaction }) => {
    const taken = await store.query(
      "update stock set count = count - 1 where item = $1 and count > 0 returning count",
      [item],
      tx,
    );

    return taken.length > 0;
  },
});

beforeAll(async () => {
  await pool.query(
    "create table stock (item text primary key, count int not null)",
  );
});

afterAll(() => pool.end());

test("pg", async () => {
  const relay = start(pg({ pool }));
  const { jobs } = relay;
  const client = await pool.connect();

  await client.query("begin");
  await client.query("insert into orders (id) values ($1)", [order.id]);
  await jobs.ship({ order: order.id }, { tx: client });
  await client.query("commit");

  client.release();
  await expectOne(relay);
});

test("Kysely", async () => {
  const db = new Kysely<{ orders: { id: string } }>({
    dialect: new PostgresDialect({ pool }),
  });

  const relay = start(kysely({ db }));
  const { jobs } = relay;

  await db.transaction().execute(async (tx) => {
    await tx.insertInto("orders").values(order).execute();
    await jobs.ship({ order: order.id }, { tx });
  });

  await expectOne(relay);
});

test("Drizzle", async () => {
  const orders = pgTable("orders", { id: text().primaryKey() });
  const db = connect({ client: pool });
  const relay = start(drizzle({ db }));
  const { jobs } = relay;

  await db.transaction(async (tx) => {
    await tx.insert(orders).values(order);
    await jobs.ship({ order: order.id }, { tx });
  });

  await expectOne(relay);
});

test("a table of a library", async () => {
  const store = pg({ pool });
  const stock = createStock(store);
  const { jobs, worker } = start(store);

  await pool.query("insert into stock (item, count) values ('o1', 1)");
  await jobs.ship({ order: order.id }, { tx: "none" });

  const heard: boolean[] = [];

  const { drain } = worker({
    ship: async ({ order: item }, { finish }) => {
      await finish(async (tx) => {
        heard.push(await stock.take(item, { tx }));
        heard.push(await stock.take(item, { tx }));
      });
    },
  });

  await drain();

  expect(heard).toEqual([true, false]);
  await pool.query("truncate jobs, orders");
});

test("a connection that breaks is reported, and Kysely goes on", async () => {
  const db = new Kysely<object>({ dialect: new PostgresDialect({ pool }) });
  const store = kysely({ db });

  await store.now();

  // Behind PgBouncer nobody would see PostgreSQL close it.
  for (const socket of sockets) {
    socket.destroy();
  }

  await expect.poll(() => reported.length).toBeGreaterThan(0);

  expect(await store.now()).toBeGreaterThan(0);
});

// It loads a whole PostgreSQL first.
test("PGlite", { timeout: 30_000 }, async () => {
  const db = new PGlite();

  await db.exec(schema);

  const relay = start(pglite({ db }));
  const { jobs } = relay;

  await db.transaction(async (tx) => {
    await jobs.ship({ order: order.id }, { tx });
  });

  expect(await relay.worker({ ship: async () => {} }).drain()).toBe(1);
  await db.close();
});
