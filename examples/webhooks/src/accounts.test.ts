import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { listLost, platform } from "src/accounts";
import { expect, test } from "vitest";

/** As Stripe says it when somebody has disconnected. */
const refusal = Object.assign(
  new Error("Application access may have been revoked."),
  { type: "StripePermissionError", code: "account_invalid" },
);

/** What Stripe lists for each account. It does not say again whose it is. */
const createStripe = () => {
  const listed = new Map<string, object[]>([
    ["acct_ada", []],
    ["acct_bob", []],
  ]);

  const troubles = new Map<string, Error>();

  return {
    listed,
    troubles,
    async *accounts() {
      yield* listed.keys();
    },
    async *listEvents(_: object, account: string) {
      const trouble = troubles.get(account);

      if (trouble !== undefined) {
        throw trouble;
      }

      yield* listed.get(account) ?? [];
    },
  };
};

/** From a time when Dock was there already. */
const lost = {
  id: "evt_lost",
  type: "invoice.paid",
  created: Date.UTC(2026, 0, 2, 6) / 1_000,
  data: { object: { total: 7 } },
};

const start = () =>
  simulate(new Relay({ store: memory(), jobs: { platform } }), {
    world: () => ({
      stripe: createStripe(),
      revenue: new Map<string, number>(),
      looked: new Set<string>(),
    }),
    work: ({ stripe, revenue, looked }) => ({
      platform: {
        connect: {
          "invoice.paid": async ({ total }, { event }) => {
            const { account } = event.envelope;

            revenue.set(account, (revenue.get(account) ?? 0) + total);
          },
          missed: listLost(stripe),
          follow: {
            customer: {
              look: async ({ id }) => {
                looked.add(id);
              },
              everyone: () => [],
            },
          },
        },
      },
    }),
  });

test("each account has its own money, and its own customers", async () => {
  const { receive, run, world } = start();
  const { connect } = receive.platform;

  await connect(
    "invoice.paid",
    { total: 20 },
    { event: { envelope: { account: "acct_ada" } } },
  );
  await connect(
    "customer.updated",
    { id: "cus_1" },
    { event: { envelope: { account: "acct_bob" } } },
  );
  await run();

  expect(world.revenue).toEqual(new Map([["acct_ada", 20]]));
  expect(world.looked).toEqual(new Set(["acct_bob/cus_1"]));
});

test("what never came is found at each account, and is the money of this one", async () => {
  const { advance, world, jobs } = start();

  await advance("25h");

  world.stripe.listed.get("acct_bob")?.push(lost);

  await advance("2d");

  expect(await jobs.platform.failed()).toEqual([]);
  expect(world.revenue).toEqual(new Map([["acct_bob", 7]]));
});

test("an account that has left is no reason not to ask the others", async () => {
  const { advance, world, jobs } = start();

  await advance("25h");

  world.stripe.troubles.set("acct_ada", refusal);
  world.stripe.listed.get("acct_bob")?.push(lost);

  await advance("10d");

  expect(await jobs.platform.failed()).toEqual([]);
  expect(world.revenue).toEqual(new Map([["acct_bob", 7]]));
});

test("any other trouble is told", async () => {
  const { advance, world, jobs } = start();

  await advance("25h");
  world.stripe.troubles.set("acct_ada", new Error("Too many requests"));
  await advance("10d");

  const [failed] = await jobs.platform.failed();

  expect(failed?.reason).toContain("Too many requests");
});
