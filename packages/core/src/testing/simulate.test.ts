import { memory } from "src/testing/memory";
import { simulate } from "src/testing/simulate";
import { createMailbox } from "src/testing/simulation/createMailbox.fixture";
import type { Duration } from "src/types/Duration";
import { every } from "src/utils/every";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { expect, test } from "vitest";
import { z } from "zod";

const input = z.object({ id: z.string() });
const none: { tx: "none" } = { tx: "none" };

const createWorld = () => {
  const list: string[] = [];

  return {
    seen: {
      list,
      add: async (text: string) => {
        list.push(text);
      },
    },
  };
};

test("run works until nothing is due, and advance from one moment to the next", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { one: job({ input }), daily: every("1d") },
  });

  const app = simulate(relay, {
    world: createWorld,
    work: ({ seen }) => ({
      one: ({ id }) => seen.add(id),
      daily: ({ at }) => seen.add(at.toISOString().slice(0, 10)),
    }),
  });

  await app.jobs.one({ id: "now" }, none);
  await app.jobs.one({ id: "later" }, { ...none, in: "36h" });

  expect(await app.run()).toBe(1);

  await app.advance("3d");

  expect(app.world.seen.list).toEqual([
    "now",
    "2026-01-02",
    "later",
    "2026-01-03",
    "2026-01-04",
  ]);
});

test("each simulation has its own world and its own store", async () => {
  const relay = new Relay({ store: memory(), jobs: { one: job({ input }) } });

  const open = () =>
    simulate(relay, {
      world: createWorld,
      work: ({ seen }) => ({ one: ({ id }) => seen.add(id) }),
    });

  const [first, second] = [open(), open()];

  await first.jobs.one({ id: "a" }, none);
  await second.run();
  await first.run();

  expect([first, second].map(({ world }) => world.seen.list)).toEqual([
    ["a"],
    [],
  ]);
});

test("receive sends to a part, also in a group, and again with the same id", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { house: { mailbox: createMailbox(), clean: job({ input }) } },
  });

  const app = simulate(relay, {
    world: createWorld,
    work: ({ seen }) => ({
      house: {
        mailbox: {
          post: {
            "letter.came": ({ text }, { event }) =>
              seen.add(`${text} ${event.id} ${event.at.toISOString()}`),
          },
        },
        clean: async () => {},
      },
    }),
  });

  const { post } = app.receive.house.mailbox;

  expect(await post("letter.came", { text: "hi" }, { times: 3 })).toEqual([
    200, 208, 208,
  ]);

  await post("letter.came", { text: "again" });
  await post(
    "letter.came",
    { text: "old" },
    { event: { id: "7", at: new Date(0) } },
  );
  await app.run();

  expect(app.world.seen.list).toEqual([
    "hi post-1 2026-01-01T00:00:00.000Z",
    "again post-2 2026-01-01T00:00:00.000Z",
    "old 7 1970-01-01T00:00:00.000Z",
  ]);
});

test("a part hears whatever else a test says about an event", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { mailbox: createMailbox() },
  });

  const app = simulate(relay, {
    world: createWorld,
    work: ({ seen }) => ({
      mailbox: {
        post: { "letter.came": async ({ text }) => seen.add(text) },
      },
    }),
  });

  await app.receive.mailbox.post(
    "letter.came",
    { text: "hi" },
    { event: { from: "Ada" } },
  );
  await app.run();

  expect(app.world.seen.list).toEqual(["hi from Ada"]);
});

class Shelf {
  #books: string[] = [];

  put = async (book: string) => {
    this.#books.push(book);
  };

  list() {
    return this.#books;
  }

  get size() {
    return this.#books.length;
  }
}

test("an attack leaves the services as they are: what answers at once, what is nested, what is a class", async () => {
  const relay = new Relay({ store: memory(), jobs: { one: job({ input }) } });
  const sizes = new Set<string>();

  const app = simulate(relay, {
    world: () => ({
      now: () => 5,
      deep: { shelf: new Shelf(), names: new Map([["a", "Ada"]]) },
      frozen: Object.freeze({ mark: () => "!", signs: new Set(["?"]) }),
      Shelf,
    }),
    work: ({ now, deep: { shelf, names }, frozen, Shelf: Other }) => ({
      one: async ({ id }) => {
        const other = new Other();

        await other.put("other");

        const [sign] = [...frozen.signs];

        await shelf.put(`${names.get(id)} ${now() + 1}${frozen.mark()}${sign}`);
        sizes.add(`${typeof shelf.size} ${other.size}`);
      },
    }),
  });

  const { stories } = await app.attack({
    troubles: 1,
    act: ({ jobs }) => jobs.one({ id: "a" }, none),
    check: ({ world }) => {
      expect(new Set(world.deep.shelf.list())).toEqual(new Set(["Ada 6!?"]));
    },
  });

  // Its two steps are `deep.shelf.put` and the end, with four kinds of trouble and two.
  expect(stories).toBe(7);
  expect([...sizes]).toEqual(["number 1"]);
});

test("in an attack a schedule only runs when it is told to", async () => {
  const relay = new Relay({ store: memory(), jobs: { often: every("1m") } });

  const app = simulate(relay, {
    world: createWorld,
    work: ({ seen }) => ({ often: () => seen.add("run") }),
  });

  await app.attack({
    act: async () => {},
    check: ({ world }) => {
      expect(world.seen.list).toEqual([]);
    },
  });

  const attack = app.attack({
    act: ({ jobs }) => jobs.often.now(),
    check: ({ world }) => {
      expect(world.seen.list).toHaveLength(1);
    },
  });

  await expect(attack).rejects.toThrow("1. seen.add, but its answer is lost");
});

test("act may let time pass, and order again after the work is done", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: {
      one: job({ input, unique: { by: ({ id }) => id, until: "done" } }),
    },
  });

  const app = simulate(relay, {
    world: createWorld,
    work: ({ seen }) => ({
      one: ({ id }, { finish, job: { attempt } }) =>
        finish(async () => {
          await seen.add(`${id} ${attempt}`);
        }),
    }),
  });

  const { stories } = await app.attack({
    act: async ({ jobs, run, advance }) => {
      await jobs.one({ id: "a" }, none);
      await run();
      await advance("1h");
      await jobs.one({ id: "a" }, none);
    },
    check: async ({ jobs, world }) => {
      expect(await jobs.one.failed()).toEqual([]);
      expect(world.seen.list.length).toBeGreaterThan(1);
    },
  });

  expect(stories).toBeGreaterThan(100);
});

test("work without an end is stopped with a reason", async () => {
  const relay = new Relay({ store: memory(), jobs: { one: job({ input }) } });

  const attack = (wait: Duration) =>
    simulate(relay, {
      world: createWorld,
      work: () => ({ one: async (_, { later }) => later(wait) }),
    }).attack({
      act: ({ jobs }) => jobs.one({ id: "a" }, none),
      check: () => {},
    });

  const reason = "After 1000 steps the work of this attack is still not over";

  await expect(attack("1m")).rejects.toThrow(reason);
  await expect(attack("0s")).rejects.toThrow(reason);
});

test("what goes wrong in act is no story", async () => {
  const relay = new Relay({ store: memory(), jobs: { one: job({ input }) } });

  const app = simulate(relay, {
    world: createWorld,
    work: () => ({ one: async () => {} }),
  });

  const attack = app.attack({
    act: async () => {
      throw new Error("no act");
    },
    check: () => {},
  });

  await expect(attack).rejects.toThrow(/^no act$/);
  await expect(
    app.attack({ act: async () => {}, check: () => {}, troubles: -1 }),
  ).rejects.toThrow("troubles is -1. Write a whole number from 0 up.");
});
