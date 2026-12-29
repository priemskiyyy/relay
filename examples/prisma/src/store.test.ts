import { setTimeout as wait } from "node:timers/promises";
import type { Order } from "@priemskiyyy/relay";
import { prisma } from "@priemskiyyy/relay-postgres/prisma";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "src/generated/prisma/client";
import type { Prisma } from "src/generated/prisma/client";
import { openShop } from "src/shop";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, beforeEach, expect, test } from "vitest";

const url = await createDatabase("store");
const { db, relay, jobs } = openShop({ url });
const store = prisma({ db });
const adapter = new PrismaPg({ connectionString: url });

const createOrder = (task: string): Order => ({
  task,
  was: [],
  key: "a",
  until: "forever",
  lane: "",
  input: {},
  start: { kind: "now" },
});

const listOrdered = () => db.$queryRaw`select task, key from jobs order by id`;

beforeEach(async () => {
  await db.$executeRaw`truncate jobs`;
});

afterAll(() => db.$disconnect());

test("a client that a helper takes for a transaction is refused", async () => {
  // Prisma says itself that its client is a `TransactionClient`, so TypeScript cannot help here.
  const place = (tx: Prisma.TransactionClient) =>
    jobs.ship({ order: "o1" }, { tx });

  await expect(place(db)).rejects.toThrow("`tx` is the client itself");
  expect(await listOrdered()).toEqual([]);

  await db.$transaction((tx) => place(tx));
  expect(await listOrdered()).toEqual([{ task: "ship", key: "o1" }]);
});

test("a rename that somebody is in the way of comes back later", async () => {
  await store.add([createOrder("old")], null);

  await db.$transaction(async (tx) => {
    await store.add([createOrder("new")], tx);
    expect(await store.rename({ from: "old", to: "new" })).toBe(0);
  });

  expect(await store.rename({ from: "old", to: "new" })).toBe(1);
  expect(await listOrdered()).toEqual([{ task: "new", key: "a" }]);
});

test("a question that comes after its transaction is refused", async () => {
  const ended: Prisma.TransactionClient[] = [];

  await store.transaction(async (tx) => {
    ended.push(tx);

    return tx;
  });

  for (const tx of ended) {
    await expect(store.query("select 1 as one", [], tx)).rejects.toThrow();
  }

  expect(ended).toHaveLength(1);
});

test("a quoted `$5` stays, and a big number that is cast is read as with every client", async () => {
  expect(
    await store.query(
      "select 'costs $5' as label, $1::text as value, count(*)::int as count, sum(big)::float8 as sum, max(big)::text as max from (values (5000000000::bigint), (1)) as numbers (big)",
      ["v"],
      null,
    ),
  ).toEqual([
    {
      label: "costs $5",
      value: "v",
      count: 2,
      sum: 5_000_000_001,
      max: "5000000000",
    },
  ]);
});

test("a transaction that took too long says so", async () => {
  const hasty = new PrismaClient({
    adapter,
    transactionOptions: { timeout: 100 },
  });

  const saved = prisma({ db: hasty }).transaction(() => wait(300));

  await expect(saved).rejects.toThrow("100 ms");
  await hasty.$disconnect();
});

test("a question that failed, and whose error somebody caught, saves nothing", async () => {
  const saved = store.transaction(async (tx) => {
    await store.add([createOrder("new")], tx);
    await expect(tx.$queryRaw`select 1 / 0`).rejects.toThrow();
  });

  await expect(saved).rejects.toThrow("somebody caught its error");
  expect(await listOrdered()).toEqual([]);
});

test("beside a client with another isolation level, Relay has one of its own", async () => {
  const strict = new PrismaClient({
    adapter,
    transactionOptions: { isolationLevel: "Serializable" },
  });

  const readLevel = (tx: Prisma.TransactionClient) =>
    tx.$queryRaw`select current_setting('transaction_isolation') as level`;

  await strict.$transaction(async (tx) => {
    await jobs.ship({ order: "o1" }, { tx });
    expect(await readLevel(tx)).toEqual([{ level: "serializable" }]);
  });

  expect(await store.transaction(readLevel)).toEqual([
    { level: "read committed" },
  ]);
  expect(await listOrdered()).toEqual([{ task: "ship", key: "o1" }]);
  await strict.$disconnect();
});

test("a connection that breaks in the middle of a transaction saves neither half of it", async () => {
  const saved = store.transaction(async (tx) => {
    await store.add([createOrder("before")], tx);
    await db.$queryRaw`select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and state = 'idle in transaction'`;
    await wait(50);
    await store.add([createOrder("after")], tx);
  });

  await expect(saved).rejects.toThrow();
  expect(await listOrdered()).toEqual([]);
});

test("a job runs again when its work sends a rollback of its own", async () => {
  await jobs.ship({ order: "o1" }, { tx: "none" });

  const tries: number[] = [];

  const worker = relay.worker({
    ship: (_, { job: { attempt }, finish }) =>
      finish(async (tx) => {
        tries.push(attempt);
        await tx.$executeRawUnsafe("rollback");
      }),
  });

  await worker.drain();
  expect(tries).toEqual([1]);

  expect(
    await db.$queryRaw`select state, reason like 'Nothing was saved%' as told from jobs`,
  ).toEqual([{ state: "WAITING", told: true }]);
});
