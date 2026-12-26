import type { WorkOf } from "@priemskiyyy/relay";
import { simulate } from "@priemskiyyy/relay/testing";
import { openShop } from "src/shop";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, beforeEach, expect, test } from "vitest";

const url = await createDatabase("attack");
const { db, relay } = openShop({ url });

type Services = { db: typeof db };

const start = (work: (services: Services) => WorkOf<typeof relay>) =>
  simulate(relay, { tx: "real", world: () => ({ db }), work });

const attack = (
  app: ReturnType<typeof start>,
  { troubles = 2 }: { troubles?: number } = {},
) =>
  app.attack({
    troubles,
    act: async ({ jobs }) => {
      await db.$executeRaw`truncate orders`;
      await jobs.ship({ order: "o1" }, { tx: "none" });
    },
    check: async () => {
      expect(await db.order.count()).toBe(2);
    },
  });

beforeEach(async () => {
  await db.$executeRaw`truncate orders`;
});

afterAll(() => db.$disconnect());

test("two orders in one `finish` are there, whatever goes wrong", async () => {
  const app = start(({ db: mine }) => ({
    ship: async ({ order }, { finish }) => {
      expect(await mine.order.findUnique({ where: { id: order } })).toBeNull();

      await finish(async (tx) => {
        await tx.order.create({ data: { id: order } });
        await tx.order.create({ data: { id: `${order} too` } });
      });
    },
  }));

  expect((await attack(app)).stories).toBeGreaterThan(30);
});

test("one after the other is found, because each query is a step", async () => {
  const app = start(({ db: mine }) => ({
    ship: async ({ order }) => {
      await mine.order.create({ data: { id: order } });
      await mine.order.create({ data: { id: `${order} too` } });
    },
  }));

  await expect(attack(app)).rejects.toThrow(
    "1. db.order.create(), but its answer is lost",
  );
});

test("several queries in one transaction of Prisma are one step", async () => {
  const app = start(({ db: mine }) => ({
    ship: async ({ order }) => {
      const has = await mine.order.count({ where: { id: order } });

      if (has > 0) {
        return;
      }

      await mine.$transaction([
        mine.order.create({ data: { id: order } }),
        mine.order.create({ data: { id: `${order} too` } }),
      ]);
    },
  }));

  expect((await attack(app)).stories).toBeGreaterThan(30);
});

test("a worker that dies in a transaction of its own leaves no lock", async () => {
  const app = start(({ db: mine }) => ({
    ship: async ({ order }) => {
      await mine.$transaction(async (tx) => {
        const data = [{ id: order }, { id: `${order} too` }];

        await tx.order.createMany({ data, skipDuplicates: true });
        await mine.order.count();
      });
    },
  }));

  // Each story in which one worker waits for the lock of a slow one takes a moment.
  expect((await attack(app, { troubles: 1 })).stories).toBeGreaterThan(8);
}, 20_000);
