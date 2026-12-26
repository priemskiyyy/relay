import { readFileSync } from "node:fs";
import { schema } from "@priemskiyyy/relay-postgres";
import { openShop } from "src/shop";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, beforeEach, expect, test } from "vitest";

const url = await createDatabase("shop");
const { db, relay, jobs } = openShop({ url });
const order = { id: "o1" };

const listOrdered = () => db.$queryRaw`select task, key from jobs order by id`;

const readFile = (file: string) =>
  readFileSync(new URL(file, import.meta.url), "utf8");

beforeEach(async () => {
  await db.$executeRaw`truncate jobs, orders`;
});

afterAll(() => db.$disconnect());

test("an order and its job are saved together", async () => {
  await db.$transaction(async (tx) => {
    await tx.order.create({ data: order });
    await jobs.ship({ order: order.id }, { tx });
  });

  expect(await db.order.count()).toBe(1);
  expect(await listOrdered()).toEqual([{ task: "ship", key: "o1" }]);
});

test("or not at all", async () => {
  const placed = db.$transaction(async (tx) => {
    await tx.order.create({ data: order });
    await jobs.ship({ order: order.id }, { tx });

    throw new Error("The card was refused.");
  });

  await expect(placed).rejects.toThrow("The card was refused.");
  expect(await db.order.count()).toBe(0);
  expect(await listOrdered()).toEqual([]);
});

test("a transaction in a transaction takes its own orders back", async () => {
  await db.$transaction(async (tx) => {
    await jobs.ship({ order: "kept" }, { tx });

    const inner = tx.$transaction(async (own) => {
      await jobs.ship({ order: "lost" }, { tx: own });

      throw new Error("Only this one.");
    });

    await expect(inner).rejects.toThrow("Only this one.");
  });

  expect(await listOrdered()).toEqual([{ task: "ship", key: "kept" }]);
});

test("the work saves its rows with Prisma", async () => {
  await jobs.ship({ order: order.id }, { tx: "none" });

  const worker = relay.worker({
    ship: async ({ order: id }, { finish }) =>
      finish(async (tx) => {
        await tx.order.create({ data: { id } });
      }),
  });

  expect(await worker.drain()).toBe(1);
  expect(await db.order.findMany()).toEqual([order]);
});

test("the table of Relay is a migration of the app", () => {
  expect(
    readFile("../prisma/migrations/20260101000001_jobs/migration.sql"),
  ).toBe(schema);
});
