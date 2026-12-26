import { anyOrder } from "@priemskiyyy/dock/testing";
import { simulate } from "@priemskiyyy/relay/testing";
import type { Services } from "src/services";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, expect, test, vi } from "vitest";

// The app connects to what is written there when its first file is read.
vi.stubEnv("APP_DATABASE_URL", await createDatabase("webhooks_order"));

const { sql } = await import("src/sql");
const { relay } = await import("src/relay");
const { work } = await import("src/work");

afterAll(() => sql.end());

/** Ada has canceled, so Stripe says "free" now, whatever its events say. */
const world = (): Services => ({
  stripe: { planOf: async () => "free", async *listEvents() {} },
  mail: { send: async () => {} },
  db: {
    savePlan: (tx, { id, plan }) =>
      tx`update customers set plan = ${plan} where id = ${id}`,
    async *customerIds() {
      for (const { id } of await sql<{ id: string }[]>`
        select id from customers
      `) {
        yield id;
      }
    },
  },
});

const start = () => simulate(relay, { world, work, tx: "real" });

type App = ReturnType<typeof start>;

const about = { customer: "cus_ada" };

const events = {
  created: ({ receive }: App) =>
    receive.webhooks.stripe("customer.subscription.created", about),
  canceled: ({ receive }: App) =>
    receive.webhooks.stripe("customer.subscription.deleted", about),
};

const before = async () => {
  await sql`truncate customers`;
  await sql`insert into customers (id, plan) values ('cus_ada', 'pro')`;
};

const check = async () => {
  expect(await sql`select plan from customers`).toEqual([{ plan: "free" }]);
};

test("right in every order, twice, and with one lost, in the database", async () => {
  await anyOrder(start, { before, events, check });
});

test("when the only one is lost, whoever is in the table is looked at", async () => {
  await anyOrder(start, {
    before,
    events: { canceled: events.canceled },
    check,
  });
});
