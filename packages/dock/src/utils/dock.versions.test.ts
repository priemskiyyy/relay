import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { stripe } from "src/senders/stripe";
import { dock } from "src/utils/dock";
import { startShop } from "src/utils/startShop.fixture";
import { describe, expect, test } from "vitest";
import { z } from "zod";

const HOUR = 3_600_000;

/** Where the time of a store in memory begins. */
const BEGIN = Date.UTC(2026, 0, 1);

const at = (hours: number) => new Date(BEGIN + hours * HOUR);

/** One that happened so many hours after the beginning, as Stripe lists it. */
const list = (id: string, type: string, hours: number) => ({
  id,
  type,
  created: at(hours).getTime() / 1_000,
});

describe("a search, while an old and a new version of the app run side by side", () => {
  test("waits for the version that knows this sender", async () => {
    const store = memory();
    const { asked, first, second } = startShop(store);

    await second.jobs.again({ since: at(-24) });
    await first.worker.drain();
    await store.advanceTo("2m", second.worker.drain);

    expect(asked).toEqual([{ since: at(-24), types: ["invoice.paid"] }]);
  });

  test("waits for the version that knows all the names", async () => {
    const store = memory();
    const { asked, second, third } = startShop(store);

    await third.jobs.again({ since: at(-24) });
    await second.worker.drain();
    await store.advanceTo("2m", third.worker.drain);

    expect(asked).toEqual([
      { since: at(-24), types: ["invoice.paid", "customer.created"] },
    ]);
  });

  test("waits for the version that wants lost events", async () => {
    const store = memory();
    const { asked, second } = startShop(store);

    const webhooks = dock({
      stripe: stripe({
        secrets: ["a-long-secret"],
        events: { "invoice.paid": z.unknown() },
      }),
    });

    const careless = new Relay({ store, jobs: { webhooks } }).worker({
      webhooks: { stripe: { "invoice.paid": async () => {}, missed: null } },
    });

    await second.jobs.again({ since: at(-24) });
    await careless.drain();
    await store.advanceTo("2m", second.worker.drain);

    expect(asked).toEqual([{ since: at(-24), types: ["invoice.paid"] }]);
  });

  test("fails after an hour when somebody asked for it and nobody knows the sender", async () => {
    const store = memory();
    const { first, second } = startShop(store);

    await second.jobs.again({ since: at(-24) });
    await store.advanceTo("2h", first.worker.drain);

    expect(await second.jobs.failed()).toMatchObject([
      { reason: "nobody here asks stripe for lost events any more" },
    ]);
  });

  test("ends without a word when it was only the usual one", async () => {
    const store = memory();
    const { asked, first, second } = startShop(store);

    await store.advanceTo("25h", second.worker.drain);
    await store.advanceTo("50h", first.worker.drain);

    expect(await second.jobs.failed()).toEqual([]);

    const before = asked.length;

    // The sender is there again, and so are the searches.
    await store.advanceTo("50h", second.worker.drain);

    expect(asked.length).toBeGreaterThan(before);
  });
});

describe("a name that is new in `events`", () => {
  test("is asked for from the next search on, because another program may have done the older ones", async () => {
    const store = memory();
    const { asked, done, notes, listed, second, third } = startShop(store);

    await store.advanceTo("49h", second.worker.drain);
    listed.push(list("evt_ada", "customer.created", 50));
    await store.advanceTo("1h", second.worker.drain);

    const before = asked.length;

    await store.advanceTo("25h", third.worker.drain);

    expect(asked.slice(before).map(({ types }) => types)).toEqual([
      ["invoice.paid"],
    ]);

    listed.push(list("evt_grace", "customer.created", 77));
    await store.advanceTo("48h", third.worker.drain);

    expect(asked.at(-1)?.types).toEqual(["invoice.paid", "customer.created"]);
    expect(done).toEqual(["evt_grace"]);
    expect(notes).toMatchObject([{ event: { id: "evt_grace" } }]);
  });
});

test("a name that is gone is not asked for any more, and the others are", async () => {
  const store = memory();
  const { asked, second, third } = startShop(store);

  await store.advanceTo("49h", third.worker.drain);

  const before = asked.length;

  await store.advanceTo("50h", second.worker.drain);

  const types = asked.slice(before).map((one) => one.types);

  expect(types.length).toBeGreaterThan(0);
  expect(new Set(types.flat())).toEqual(new Set(["invoice.paid"]));
});

test("when all names are new, nobody is asked for everything that there is", async () => {
  const store = memory();
  const asked: string[][] = [];
  const { second } = startShop(store);

  const webhooks = dock({
    stripe: stripe({
      secrets: ["a-long-secret"],
      events: { "payout.paid": z.unknown() },
    }),
  });

  const worker = new Relay({ store, jobs: { webhooks } }).worker({
    webhooks: {
      stripe: {
        "payout.paid": async () => {},
        missed: ({ types }) => {
          asked.push(types);

          return [];
        },
      },
    },
  });

  await store.advanceTo("49h", second.worker.drain);
  await store.advanceTo("50h", worker.drain);

  expect(asked.length).toBeGreaterThan(0);
  expect(new Set(asked.flat())).toEqual(new Set(["payout.paid"]));
  expect(asked).not.toContainEqual([]);
});
