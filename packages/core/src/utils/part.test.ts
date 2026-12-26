import { memory } from "src/testing/memory";
import { simulate } from "src/testing/simulate";
import type { Leaf } from "src/types/Leaf";
import type { Listing } from "src/types/Listing";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { Ordered } from "src/types/Ordered";
import type { Part } from "src/types/Part";
import type { PartOrder } from "src/types/PartOrder";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { every } from "src/utils/every";
import { job } from "src/utils/job";
import { part } from "src/utils/part";
import { Relay } from "src/utils/Relay";
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";

type Shape = {
  water: Leaf<{ plant: string }, object>;
  plants: Listing<object, string>;
};

type Garden = Part<
  Shape,
  { water: (...plants: string[]) => Promise<Ordered[]> }
>;

const input = z.object({ plant: z.string() });

const handler = z.custom<(...given: unknown[]) => unknown>(
  (value) => typeof value === "function",
);

const handlers = z.object({ water: handler, plants: handler });

/** A part with a job, a job that is ordered by another one, and a schedule. */
const createGarden = (): Garden => {
  const toOrder = (plant: string): PartOrder => ({
    job: "water",
    input: { plant },
    key: plant,
    until: "started",
    lane: plant,
  });

  return part({
    jobs: {
      water: job({ input, retry: { times: 0 } }),
      again: every("1d"),
    },
    open: ({ add }) => ({
      water: (...plants: string[]) => add(plants.map(toOrder), { tx: "none" }),
    }),
    isList: ([name]) => name === "plants",
    send: async () => 200,
    handle: (given, { add }) => {
      const { water, plants } = handlers.parse(given);

      return {
        water: async (value, tools) => {
          await water(input.parse(value), tools);
        },
        again: async () => {
          const all = z.array(z.string()).parse(plants({}));

          await add(all.map(toOrder), { tx: "none" });
        },
      };
    },
  });
};

const start = () => {
  const watered: string[] = [];

  const app = simulate(
    new Relay({
      store: memory(),
      jobs: { home: { garden: createGarden() } },
    }),
    {
      world: () => ({ watered }),
      work: ({ watered: done }) => ({
        home: {
          garden: {
            water: async ({ plant }, { fail }) => {
              if (plant === "cactus") {
                fail("it wants no water");
              }

              done.push(plant);
            },
            plants: () => ["fern", "rose"],
          },
        },
      }),
    },
  );

  return { app, watered };
};

type Park = Part<
  { gates: Leaf<object, object>; garden: Shape },
  { open: () => Promise<Ordered[]>; plant: () => Promise<Ordered[]> }
>;

const parkHandlers = z.object({ gates: handler, garden: z.unknown() });

/** A part of another library, which is built around the garden and has a job of its own. */
const createPark = (): Park => {
  const { rules } = createGarden()["~relay"];

  return part({
    jobs: { ...rules.jobs, gates: job({ input: z.object({}) }) },
    open: (tools) => ({
      ...rules.open(tools),
      open: () =>
        tools.add(
          [{ job: "gates", input: {}, key: null, until: "forever", lane: "" }],
          { tx: "none" },
        ),
      plant: () =>
        tools.add(
          ["fern", "cactus"].map((plant) => ({
            job: "water",
            input: { plant },
            key: plant,
            until: "started",
            lane: "",
          })),
          { tx: "none" },
        ),
    }),
    isList: ([first, ...rest]) => first === "garden" && rules.isList(rest),
    send: rules.send,
    handle: (given, tools) => {
      const { gates, garden } = parkHandlers.parse(given);

      return {
        ...rules.handle(garden, tools),
        gates: async (value, more) => {
          await gates(value, more);
        },
      };
    },
  });
};

describe("a part around the part of another library", () => {
  const visit = () => {
    const seen: string[] = [];

    const app = simulate(
      new Relay({ store: memory(), jobs: { park: createPark() } }),
      {
        world: () => ({}),
        work: () => ({
          park: {
            gates: async () => {
              seen.push("open");
            },
            garden: {
              water: async ({ plant }, { fail }) => {
                if (plant === "cactus") {
                  fail("it wants no water");
                }

                seen.push(plant);
              },
              plants: () => ["rose"],
            },
          },
        }),
      },
    );

    return { app, seen };
  };

  test("does the jobs of both", async () => {
    const { app, seen } = visit();

    await app.jobs.park.open();
    await app.jobs.park.plant();
    await app.run();

    expect(seen.toSorted()).toEqual(["fern", "open"]);
  });

  test("runs the schedule of the inner one, which orders more work", async () => {
    const { app, seen } = visit();

    await app.advance("25h");

    expect(seen).toEqual(["rose"]);
  });

  test("finds and replays what failed in the inner one", async () => {
    const { app } = visit();

    await app.jobs.park.plant();
    await app.run();

    expect(await app.jobs.park.failed()).toMatchObject([
      { reason: "it wants no water", input: { plant: "cactus" } },
    ]);
    expect(await app.jobs.park.replay()).toBe(1);
  });
});

describe("a part with several jobs", () => {
  test("its call orders one of its jobs, and says for each whether it is new", async () => {
    const { app, watered } = start();

    expect(await app.jobs.home.garden.water("fern", "rose", "fern")).toEqual([
      { status: "queued" },
      { status: "queued" },
      { status: "duplicate" },
    ]);

    await app.run();

    expect(watered).toEqual(["fern", "rose"]);
  });

  test("its schedule runs by itself, and orders more work in the same store", async () => {
    const { app, watered } = start();

    await app.advance("49h");

    expect(watered).toEqual(["fern", "rose", "fern", "rose"]);
  });

  test("what failed is found and replayed, whichever of its jobs it was", async () => {
    const { app } = start();

    await app.jobs.home.garden.water("cactus");
    await app.run();

    expect(await app.jobs.home.garden.failed()).toMatchObject([
      { reason: "it wants no water" },
    ]);
    expect(await app.jobs.home.garden.replay()).toBe(1);
  });

  test("a missing handler is told before the worker starts", () => {
    const relay = new Relay<{ garden: Garden }, MemoryTransaction>({
      store: memory(),
      jobs: { garden: createGarden() },
    });

    expect(() => {
      Reflect.apply(relay.worker, relay, [{ garden: { plants: () => [] } }]);
    }).toThrow();
  });

  test("its handlers are made once for a worker, so its jobs can share what they need", () => {
    let made = 0;

    const pair = part<object, object>({
      jobs: { one: job({ input }), two: job({ input }) },
      open: () => ({}),
      isList: () => false,
      send: async () => 200,
      handle: () => {
        made += 1;

        return { one: async () => {}, two: async () => {} };
      },
    });

    const relay = new Relay({
      store: memory(),
      jobs: { left: pair, right: pair },
    });

    relay.worker({ left: {}, right: {} });

    expect(made).toBe(2);
  });

  test("what failed is listed from all of its jobs, and one id replays or dismisses one", async () => {
    const order = (name: string): PartOrder => ({
      job: name,
      input: { plant: name },
      key: null,
      until: "forever",
      lane: "",
    });

    const pair = part<object, { both: () => Promise<Ordered[]> }>({
      jobs: {
        one: job({ input, retry: { times: 0 } }),
        two: job({ input, retry: { times: 0 } }),
      },
      open: ({ add }) => ({
        both: () => add([order("one"), order("two")], { tx: "none" }),
      }),
      isList: () => false,
      send: async () => 200,
      handle: () => {
        const refuse = async (value: unknown) => {
          throw new Error(`${input.parse(value).plant} is dry`);
        };

        return { one: refuse, two: refuse };
      },
    });

    const relay = new Relay({ store: memory(), jobs: { pair } });

    await relay.jobs.pair.both();
    await relay.worker({ pair: {} }, { onError: () => {} }).drain();

    const failed = await relay.jobs.pair.failed();

    expect(failed.map(({ reason }) => reason)).toEqual([
      "one is dry",
      "two is dry",
    ]);

    expect(await relay.jobs.pair.replay(`${failed[1]?.id}`)).toBe(1);
    expect(await relay.jobs.pair.failed()).toHaveLength(1);
    expect(await relay.jobs.pair.dismiss()).toBe(1);
    expect(await relay.jobs.pair.failed()).toEqual([]);
  });

  test("what it orders waits as long as it says, and is undone with its transaction", async () => {
    const watered: string[] = [];

    const order = (plant: string, more: Pick<PartOrder, "in">): PartOrder => ({
      job: "",
      input: { plant },
      key: plant,
      until: "forever",
      lane: "",
      ...more,
    });

    const garden = part<object, object>({
      jobs: { "": job({ input }), morning: every("1d") },
      open: () => ({}),
      isList: () => false,
      send: async () => 200,
      handle: (_given, { add }) => ({
        "": async (value) => {
          watered.push(input.parse(value).plant);
        },
        morning: async (_value, { finish }) => {
          await add([order("late", { in: "2h" })], { tx: "none" });

          await finish(async (tx) => {
            await add([order("undone", {})], { tx });

            throw new Error("the save failed");
          });
        },
      }),
    });

    const app = simulate(new Relay({ store: memory(), jobs: { garden } }), {
      world: () => ({}),
      work: () => ({ garden: {} }),
    });

    await app.advance("25h");

    expect(watered).toEqual([]);

    await app.advance("2h");

    expect(watered).toEqual(["late"]);
  });

  test("it says whether it has a transaction, like every order", async () => {
    const forgetful = part<object, { go: () => Promise<Ordered[]> }>({
      jobs: { water: job({ input }) },
      open: ({ add }) => ({ go: () => callUntyped(add, [], {}) }),
      isList: () => false,
      send: async () => 200,
      handle: () => ({}),
    });

    const relay = new Relay({ store: memory(), jobs: { forgetful } });

    await expect(relay.jobs.forgetful.go()).rejects.toThrow("there is no `tx`");
  });

  test("its jobs have their names below its own, and none of them is an orphan", async () => {
    const relay = new Relay({
      store: memory(),
      jobs: { garden: createGarden() },
    });

    await relay.jobs.garden.water("fern");

    expect(await relay.orphans()).toEqual([]);
  });

  test("the jobs of one order are written kind by kind, so two orders cannot wait for each other", async () => {
    const store = memory();
    const written: string[] = [];

    const order = (name: string, plant: string): PartOrder => ({
      job: name,
      input: { plant },
      key: plant,
      until: "forever",
      lane: "",
    });

    const pair = part<object, { add: () => Promise<Ordered[]> }>({
      jobs: { one: job({ input }), two: job({ input }) },
      open: ({ add }) => ({
        add: () =>
          add([order("two", "a"), order("two", "a"), order("one", "b")], {
            tx: "none",
          }),
      }),
      isList: () => false,
      send: async () => 200,
      handle: () => ({}),
    });

    const relay = new Relay({
      store: {
        ...store,
        add: (orders, tx) => {
          written.push(...orders.map(({ task }) => task));

          return store.add(orders, tx);
        },
      },
      jobs: { pair },
    });

    // The answers stay in the order in which it asked.
    expect(await relay.jobs.pair.add()).toEqual([
      { status: "queued" },
      { status: "duplicate" },
      { status: "queued" },
    ]);

    expect(written).toEqual(["pair.one", "pair.two", "pair.two"]);
  });

  test("whoever orders nothing does not ask the store", async () => {
    const quiet = part<object, { ask: () => Promise<Ordered[]> }>({
      jobs: { "": job({ input }) },
      open: ({ add }) => ({ ask: () => add([], { tx: "none" }) }),
      isList: () => false,
      send: async () => 200,
      handle: () => ({}),
    });

    const store = memory();
    const add = vi.spyOn(store, "add");
    const relay = new Relay({ store, jobs: { quiet } });

    expect(await relay.jobs.quiet.ask()).toEqual([]);
    expect(add).not.toHaveBeenCalled();
  });

  test("a store may be a class that needs its `this`", async () => {
    const inner = memory();

    class Clock {
      #time = 7;

      async now() {
        return this.#time;
      }
    }

    const clock = part<object, { ask: () => Promise<number> }>({
      jobs: { "": job({ input }) },
      open: ({ now }) => ({ ask: () => now() }),
      isList: () => false,
      send: async () => 200,
      handle: () => ({}),
    });

    // What a class has is no property of its own, so the other functions come from outside.
    const store = Object.assign(new Clock(), inner, {
      now: Reflect.get(Clock.prototype, "now"),
    });

    const relay = new Relay({ store, jobs: { clock } });

    expect(await relay.jobs.clock.ask()).toBe(7);
  });

  test("what failed is the oldest hundred of all its jobs, and not a hundred of each", async () => {
    const order = (name: string, plant: string): PartOrder => ({
      job: name,
      input: { plant },
      key: null,
      until: "forever",
      lane: "",
    });

    const pair = part<object, { add: (plant: string) => Promise<Ordered[]> }>({
      jobs: {
        one: job({ input, retry: { times: 0 } }),
        two: job({ input, retry: { times: 0 } }),
      },
      open: ({ add }) => ({
        add: (plant) =>
          add([order("one", plant), order("two", plant)], { tx: "none" }),
      }),
      isList: () => false,
      send: async () => 200,
      handle: () => {
        const refuse = async (value: unknown) => {
          throw new Error(input.parse(value).plant);
        };

        return { one: refuse, two: refuse };
      },
    });

    const relay = new Relay({ store: memory(), jobs: { pair } });
    const plants = Array.from({ length: 60 }, (_, index) => `${index}`);

    for (const plant of plants) {
      await relay.jobs.pair.add(plant);
    }

    await relay.worker({ pair: {} }, { onError: () => {} }).drain();

    const failed = await relay.jobs.pair.failed();

    expect(failed.map(({ reason }) => reason)).toEqual(
      plants.slice(0, 50).flatMap((plant) => [plant, plant]),
    );
  });

  test("it cannot order what is not its own", async () => {
    const stranger = part<object, { go: () => Promise<Ordered[]> }>({
      jobs: { water: job({ input }) },
      open: ({ add }) => ({
        go: () =>
          add(
            [
              {
                job: "bank",
                input: {},
                key: null,
                until: "forever",
                lane: "",
              },
            ],
            { tx: "none" },
          ),
      }),
      isList: () => false,
      send: async () => 200,
      handle: () => ({}),
    });

    const relay = new Relay({ store: memory(), jobs: { stranger } });

    await expect(relay.jobs.stranger.go()).rejects.toThrow(
      'stranger has no job "bank" of its own.',
    );
  });
});
