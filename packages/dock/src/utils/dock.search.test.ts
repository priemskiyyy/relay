import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { stripe } from "src/senders/stripe";
import { acme } from "src/utils/acme.fixture";
import { dock } from "src/utils/dock";
import { createShop } from "src/utils/shop.fixture";
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";

const secrets = ["a-long-secret"];
const HOUR = 3_600_000;

/** Where the time of a store in memory begins. */
const BEGIN = Date.UTC(2026, 0, 1);

/** As far back as Dock can ask: it knows for 90 days what was done. */
const LONG_AGO = new Date(BEGIN - 80 * 24 * HOUR);

const invoice = z.object({ id: z.string(), total: z.number() });
const shop = stripe({ secrets, events: { "invoice.paid": invoice } });

/** One that happened so many hours after the beginning, as Stripe lists it. */
const list = (id: string, hours: number) => ({
  id,
  type: "invoice.paid",
  created: (BEGIN + hours * HOUR) / 1_000,
  data: { object: { id, total: 1 } },
});

const listIds = (all: { id: string }[]) => all.map(({ id }) => id);

/** An app that asks this for lost events, and does nothing else. */
type AnyList = AsyncIterable<unknown> | Promise<Iterable<unknown> & object>;

const startSearch = (missed: () => AnyList) => {
  const done: string[] = [];
  const webhooks = dock({ stripe: shop }, { onReceive: () => {} });

  const app = simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
    world: () => ({}),
    work: () => ({
      webhooks: {
        stripe: {
          "invoice.paid": async (_, { event }) => {
            done.push(event.id);
          },
          missed,
        },
      },
    }),
  });

  return { app, done };
};

describe("what never came", () => {
  test("is found, done once, and you hear of it", async () => {
    const { app, paid, theirs, asked, notes } = createShop({ ids: [] });

    await app.advance("25h");
    theirs.events.push(list("evt_lost", 30));
    await app.advance("72h");

    expect(paid).toEqual([{ total: 1, id: "evt_lost" }]);

    expect(notes).toEqual([
      {
        answer: "found",
        sender: "stripe",
        event: { id: "evt_lost", type: "invoice.paid" },
      },
    ]);

    expect(asked[0]?.types).toEqual(["invoice.paid"]);
  });

  test("is told too when nobody knows when it happened", async () => {
    const { app, theirs, notes } = createShop({ ids: [] });

    await app.advance("25h");

    // No calendar reaches so far.
    theirs.events.push({ ...list("evt_lost", 30), created: Number.MAX_VALUE });
    await app.advance("48h");

    expect(notes).toMatchObject([{ answer: "found" }]);
  });

  test("of a known one and a lost one in the same list, only the lost one is told", async () => {
    const { app, paid, theirs, notes } = createShop({ ids: [] });

    await app.advance("25h");
    await app.receive.webhooks.stripe(
      "invoice.paid",
      { id: "in_1", total: 1 },
      { event: { id: "evt_1" } },
    );
    theirs.events.push(list("evt_1", 25), list("evt_2", 26));
    await app.advance("72h");

    expect(notes.map(({ answer }) => answer)).toEqual(["queued", "found"]);
    expect(listIds(paid)).toEqual(["evt_1", "evt_2"]);
  });

  test("one that is only on its way is no lost one, and what nobody wants is left alone", async () => {
    const { app, paid, theirs, notes } = createShop({ ids: [] });

    await app.advance("25h");
    theirs.events.push(
      list("evt_lost", 30),
      { ...list("evt_other", 30), type: "payout.paid" },
      list("evt_late", 71.9),
    );
    await app.advance("72h");

    expect(listIds(paid)).toEqual(["evt_lost", "evt_late"]);
    expect(notes).toMatchObject([{ event: { id: "evt_lost" } }]);
  });

  test("the customer of a lost one is looked at", async () => {
    const { app, looks, theirs } = createShop({ ids: [] });

    await app.advance("25h");
    theirs.events.push({
      ...list("evt_lost", 30),
      data: { object: { id: "in_1", total: 1, customer: "cus_1" } },
    });
    await app.advance("72h");

    expect(looks).toEqual(["cus_1"]);
  });

  test("what is only followed is no alarm: `everyone` finds that", async () => {
    const { app, looks, theirs, notes } = createShop({ ids: [] });

    await app.advance("25h");
    theirs.events.push({
      ...list("evt_lost", 30),
      type: "customer.created",
      data: { object: { customer: "cus_1" } },
    });
    await app.advance("72h");

    expect(notes).toEqual([]);
    expect(looks).toEqual([]);
  });

  test("in the ten minutes before the first daily look is not too early", async () => {
    const { app, looks, asked } = createShop();
    let minutes = 0;

    while (looks.length === 0) {
      await app.advance("1m");
      minutes += 1;
    }

    await app.advance("25h");

    expect(asked[0]?.since.getTime()).toBe(BEGIN + (minutes - 10) * 60_000);
  });

  test("before Dock began is not done again, because another program may have done it", async () => {
    const { app, paid, theirs } = createShop({ ids: [] });

    theirs.events.push(list("evt_old", -100));
    await app.advance("10d");

    expect(paid).toEqual([]);
  });

  test("but it is when somebody asks, for example after a long outage", async () => {
    const { app, paid, theirs, asked } = createShop({ ids: [] });
    const since = new Date(BEGIN - 200 * HOUR);

    theirs.events.push(list("evt_old", -100));

    expect(await app.jobs.webhooks.again({ since })).toEqual([
      { status: "queued" },
      { status: "queued" },
    ]);

    await app.run();

    expect(listIds(paid)).toEqual(["evt_old"]);
    expect(asked).toEqual([{ since, types: ["invoice.paid"] }]);
  });

  test("an extra search does not stand in the way of the usual ones, and adds none to them", async () => {
    const { app, asked } = createShop({ ids: [] });

    await app.jobs.webhooks.again({ since: new Date(BEGIN - 200 * HOUR) });
    await app.advance("49h");

    // The one that was asked for, and two daily ones.
    expect(asked).toHaveLength(3);
  });

  test("an extra search runs at once, while the usual one still waits", async () => {
    const { app, asked } = createShop({ ids: [] });
    const since = new Date(BEGIN - 200 * HOUR);

    await app.advance("25h");

    const before = asked.length;

    await app.jobs.webhooks.again({ since });
    await app.run();

    expect(asked.slice(before)).toEqual([{ since, types: ["invoice.paid"] }]);
  });

  test("`null` asks nobody", async () => {
    const { app, asked } = createShop({ isSearched: false });

    await app.jobs.webhooks.again({ since: LONG_AGO });
    await app.advance("10d");

    expect(asked).toEqual([]);
    expect(await app.jobs.webhooks.failed()).toEqual([]);
  });

  test("a sender without a list is not asked, whoever wants to know", async () => {
    const mine = acme({ secrets, events: { refund: z.unknown() } });
    const webhooks = dock({ acme: mine });
    const relay = new Relay({ store: memory(), jobs: { webhooks } });

    // The looks at everybody, and no search.
    expect(await relay.jobs.webhooks.again({ since: LONG_AGO })).toHaveLength(
      1,
    );
  });

  test("without a listener it is told to the console", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const event = list("evt_1", -2);

    const app = simulate(
      new Relay({
        store: memory(),
        jobs: { webhooks: dock({ stripe: shop }) },
      }),
      {
        world: () => ({}),
        work: () => ({
          webhooks: {
            stripe: { "invoice.paid": async () => {}, missed: () => [event] },
          },
        }),
      },
    );

    await app.jobs.webhooks.again({ since: LONG_AGO });
    await app.run();

    expect(warn.mock.calls).toEqual([
      [
        "dock: stripe never delivered invoice.paid evt_1. Is your address still switched on there?",
      ],
    ]);
  });
});

describe("what Dock may have forgotten", () => {
  test("is not asked for, because it would be done again", async () => {
    const { app } = createShop({ keep: "2d", ids: [] });
    const since = new Date(BEGIN - 47.5 * HOUR);

    await expect(app.jobs.webhooks.again({ since })).rejects.toThrow(
      "Dock remembers for 2d what was done",
    );

    expect(
      await app.jobs.webhooks.again({ since: new Date(BEGIN - 46 * HOUR) }),
    ).toHaveLength(2);
  });

  test("nobody hears of it, and nothing is done twice, however long an outage was", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const { app, paid, theirs, asked, notes } = createShop({
      keep: "2d",
      ids: [],
    });

    for (let hour = 1; hour < 200; hour += 1) {
      const id = `evt_${hour}`;

      theirs.isDown = hour > 60 && hour < 150;
      theirs.events.push(list(id, hour));
      await app.receive.webhooks.stripe(
        "invoice.paid",
        { id, total: 1 },
        { event: { id, at: new Date(BEGIN + hour * HOUR) } },
      );
      await app.advance("1h");
    }

    expect(notes.filter(({ answer }) => answer === "found")).toEqual([]);
    expect(paid).toHaveLength(199);
    expect(asked.length).toBeGreaterThan(10);
  });

  test("what they list although nobody asked for it is left alone, too", async () => {
    const old = list("evt_old", -30);
    const { app, done } = startSearch(async () => [old, list("evt_1", 0)]);

    await app.jobs.webhooks.again({ since: new Date(BEGIN - 2 * HOUR) });
    await app.run();

    expect(done).toEqual(["evt_1"]);
  });
});

test("whoever asks every half hour hears of what is lost, too", async () => {
  const { app, theirs, notes } = createShop({ again: "30m", ids: [] });

  await app.advance("25h");
  theirs.events.push(list("evt_lost", 25.1));
  await app.advance("2h");

  expect(notes).toMatchObject([{ answer: "found", event: { id: "evt_lost" } }]);
});

test("a list that needs half an hour is read to its end", async () => {
  vi.useFakeTimers();

  const store = memory();
  const done: string[] = [];
  const webhooks = dock({ stripe: shop }, { onReceive: () => {} });
  const relay = new Relay({ store, jobs: { webhooks } });

  const worker = relay.worker({
    webhooks: {
      stripe: {
        "invoice.paid": async (_, { event }) => {
          done.push(event.id);
        },
        async *missed() {
          for (const minute of Array.from({ length: 30 }).keys()) {
            await new Promise((resolve) => {
              setTimeout(resolve, 60_000);
            });

            yield list(`evt_${minute}`, 0);
          }
        },
      },
    },
  });

  await relay.jobs.webhooks.again({ since: LONG_AGO });

  const run = worker.drain();

  await vi.advanceTimersByTimeAsync(31 * 60_000);
  await run;
  vi.useRealTimers();

  expect(done).toHaveLength(30);
});

describe("no search leaves a gap", () => {
  test("when Stripe is down for two days", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const { app, paid, theirs } = createShop({ ids: [] });

    await app.advance("49h");
    theirs.isDown = true;
    theirs.events.push(list("evt_1", 50));
    await app.advance("48h");
    theirs.events.push(list("evt_2", 98));
    theirs.isDown = false;
    await app.advance("48h");

    expect(listIds(paid)).toEqual(["evt_1", "evt_2"]);
  });

  test("hour by hour for two weeks, with Stripe and the workers away now and then", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const mostSleep = 45;

    for (let round = 0; round < 12; round += 1) {
      const { app, theirs, asked } = createShop({ ids: [] });
      const heard: { since: number; at: number }[] = [];
      let read = 0;
      let hour = 0;

      while (hour < 24 * 14) {
        theirs.isDown = (hour + round * 7) % 97 < round * 3;

        // The workers sleep for up to two days, and then everything is due at once.
        const sleep = (hour + round * 5) % 131 === 0 ? round * 4 + 1 : 1;

        await app.advance(`${sleep}h`);
        hour += sleep;

        if (!theirs.isDown) {
          heard.push(
            ...asked.slice(read).map(({ since }) => ({
              since: since.getTime(),
              at: BEGIN + hour * HOUR,
            })),
          );
        }

        read = asked.length;
      }

      expect(heard.length).toBeGreaterThan(6);

      for (const [index, { since, at }] of heard.entries()) {
        const last = heard[index - 1];

        expect(at).toBeGreaterThan(since);

        if (last !== undefined) {
          // It begins ten minutes before the last one did or earlier, and not at the beginning of time.
          expect(since).toBeLessThanOrEqual(last.at - 10 * 60_000);
          expect(since).toBeGreaterThan(last.at - (mostSleep + 2) * HOUR);
        }
      }
    }
  });
});

describe("a list of theirs", () => {
  test("that is a cursor and a promise at once is read to its end, and not only its first page", async () => {
    const done: string[] = [];
    const page = [{ data: [], has_more: true }];
    const webhooks = dock({ stripe: shop }, { onReceive: () => {} });

    const app = simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
      world: () => ({}),
      work: () => ({
        webhooks: {
          stripe: {
            "invoice.paid": async (_, { event }) => {
              done.push(event.id);
            },
            missed: () =>
              Object.assign(Promise.resolve(page), {
                async *[Symbol.asyncIterator]() {
                  yield list("evt_1", 0);
                  yield list("evt_2", 0);
                },
              }),
          },
        },
      }),
    });

    await app.jobs.webhooks.again({ since: LONG_AGO });
    await app.run();

    expect(done).toEqual(["evt_1", "evt_2"]);
  });

  test("with hundreds of events is stored in pieces, and each is done once", async () => {
    const events = Array.from({ length: 450 }, (_, at) => list(`evt_${at}`, 0));
    const { app, done } = startSearch(async () => [...events, ...events]);

    await app.jobs.webhooks.again({ since: LONG_AGO });
    await app.run();

    expect(done.toSorted()).toEqual(listIds(events).toSorted());
  });

  test("that breaks in the middle has not been read in vain", async () => {
    async function* listAndBreak(...events: object[]) {
      yield* events;

      throw new Error("The third page does not come");
    }

    const { app, done } = startSearch(() =>
      listAndBreak(list("evt_1", 0), list("evt_2", 0)),
    );

    await app.jobs.webhooks.again({ since: LONG_AGO });
    await app.advance("5d");

    expect(done).toEqual(["evt_1", "evt_2"]);

    // Nobody says that all is well.
    const failed = await app.jobs.webhooks.failed();

    expect(failed.map(({ reason }) => reason)).toContain(
      "The third page does not come",
    );
  });

  test("with something in it that is no event of theirs says so, instead of finding nothing", async () => {
    const { app } = startSearch(async () => [{ data: [list("evt_1", 0)] }]);

    await app.jobs.webhooks.again({ since: LONG_AGO });
    // A search is tried a hundred times, for about four days.
    await app.advance("5d");

    const failed = await app.jobs.webhooks.failed();

    expect(failed.map(({ reason }) => reason)).toContain(
      "stripe.missed gave something that is no event of stripe. Give their list back as it is.",
    );
  });

  test("with an event without an id says so, because nobody could tell whether it came already", async () => {
    const { id: _, ...nameless } = list("evt_1", 0);
    const { app, done } = startSearch(async () => [nameless]);

    await app.jobs.webhooks.again({ since: LONG_AGO });
    await app.advance("5d");

    const failed = await app.jobs.webhooks.failed();

    expect(done).toEqual([]);
    expect(failed.map(({ reason }) => reason)).toContain(
      "stripe.missed gave something that is no event of stripe. Give their list back as it is.",
    );
  });

  test("counts in seconds, so one from the second in which you begin is not too old", async () => {
    const { app, done } = startSearch(async () => [list("evt_1", -2)]);

    await app.jobs.webhooks.again({ since: new Date(BEGIN - 2 * HOUR + 900) });
    await app.run();

    expect(done).toEqual(["evt_1"]);
  });

  test("takes 20 names at once at Stripe, so Dock asks several times", async () => {
    type Many<Value> = { [name: `v1.${string}`]: Value };

    const names = Array.from({ length: 45 }, (_, at) => `v1.thing_${at}`);
    const asked: string[][] = [];

    const events: Many<z.ZodUnknown> = Object.fromEntries(
      names.map((name) => [name, z.unknown()]),
    );

    const handlers: Many<() => Promise<void>> = Object.fromEntries(
      names.map((name) => [name, async () => {}]),
    );

    const webhooks = dock({ stripe: stripe({ secrets, events }) });
    const relay = new Relay({ store: memory(), jobs: { webhooks } });

    const worker = relay.worker({
      webhooks: {
        stripe: {
          ...handlers,
          missed: ({ types }) => {
            asked.push(types);

            return [];
          },
        },
      },
    });

    await relay.jobs.webhooks.again({ since: LONG_AGO });
    await worker.drain();

    expect(asked.map(({ length }) => length)).toEqual([20, 20, 5]);
    expect(asked.flat()).toEqual(names);
  });
});

test("whatever goes wrong, a found event is done and the search goes on", async () => {
  const event = list("evt_1", 0);

  const relay = new Relay({
    store: memory(),
    jobs: {
      webhooks: dock({ stripe: shop }, { onReceive: () => {}, again: "40d" }),
    },
  });

  const app = simulate(relay, {
    world: () => {
      const ids = new Set<string>();

      return {
        done: {
          ids,
          add: async (id: string) => {
            ids.add(id);
          },
        },
      };
    },
    work: ({ done }) => ({
      webhooks: {
        stripe: {
          "invoice.paid": (_, { event: { id } }) => done.add(id),
          missed: () => [event],
        },
      },
    }),
  });

  const { stories } = await app.attack({
    act: ({ jobs }) => jobs.webhooks.again({ since: LONG_AGO }),
    check: ({ world }) => {
      expect([...world.done.ids]).toEqual(["evt_1"]);
    },
  });

  expect(stories).toBeGreaterThan(20);
});
