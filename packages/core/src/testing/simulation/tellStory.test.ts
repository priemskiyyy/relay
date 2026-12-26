import { setTimeout as wait } from "node:timers/promises";
import { memory } from "src/testing/memory";
import { tellStory } from "src/testing/simulation/tellStory";
import type { PlannedTrouble } from "src/types/internal/PlannedTrouble";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { WorkOf } from "src/types/WorkOf";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { expect, test } from "vitest";
import { z } from "zod";

const relay = new Relay({
  store: memory(),
  jobs: {
    one: job({ input: z.object({ id: z.string() }) }),
    two: job({ input: z.object({ id: z.string() }) }),
  },
});

const createWorld = () => {
  const rows: string[] = [];

  return {
    rows,
    slow: async () => {},
    quick: async () => {},
    next: async () => {},
    find: async (): Promise<string | null> => null,
    save: async (row: string, tx: MemoryTransaction) => {
      rows.push(row);
      tx.undo.push(() => rows.pop());
    },
  };
};

type World = ReturnType<typeof createWorld>;

/** One story with this trouble, of a worker that does both jobs at once. */
const tell = async (
  work: (world: World) => WorkOf<Relay<typeof relay.tree, MemoryTransaction>>,
  planned: PlannedTrouble[],
) => {
  const rows: string[] = [];

  const { story } = await tellStory<
    typeof relay.tree,
    MemoryTransaction,
    World
  >(
    { tree: relay.tree, real: memory() },
    { world: createWorld, work },
    {
      planned,
      act: async ({ jobs }) => {
        await jobs.one({ id: "1" }, { tx: "none" });
        await jobs.two({ id: "2" }, { tx: "none" });
      },
      check: ({ world }) => rows.push(...world.rows),
    },
  );

  return { lines: story.lines, rows };
};

const idle = async () => {};

test("a worker that is dead does nothing more, also not what it did beside", async () => {
  const { lines } = await tell(
    ({ slow, quick, next }) => ({
      one: async () => {
        const beside = async () => {
          await quick();
          await next();
        };

        await Promise.all([slow(), beside()]);
      },
      two: idle,
    }),
    [{ step: 0, label: "slow", trouble: "dies after" }],
  );

  expect(lines).toEqual([
    "slow, and the worker dies",
    "quick, and nobody hears its answer",
    "slow",
    "quick",
    "next",
    '"done" is saved',
    '"done" is saved',
  ]);
});

test("a transaction that is open when the worker dies is undone, and done again", async () => {
  const { lines, rows } = await tell(
    ({ slow, next, save }) => ({
      one: async () => {
        await slow();
        await next();
      },
      two: (_, { finish }) =>
        finish(async (tx) => {
          await save("2", tx);

          for (let turn = 0; turn < 20; turn += 1) {
            await Promise.resolve();
          }

          await save("3", tx);
        }),
    }),
    [{ step: 0, label: "slow", trouble: "dies after" }],
  );

  expect(lines[0]).toBe("slow, and the worker dies");
  expect(lines.filter((line) => line === "finish")).toHaveLength(1);
  expect(rows).toEqual(["2", "3"]);
});

test("a service may answer that there is nothing", async () => {
  const { lines } = await tell(
    ({ find, next }) => ({
      one: async () => {
        if ((await find()) === null) {
          await next();
        }
      },
      two: idle,
    }),
    [],
  );

  expect(lines).toContain("next");
});

test("trouble that was planned for another step does not happen", async () => {
  const { lines } = await tell(
    ({ slow }) => ({ one: slow, two: idle }),
    [{ step: 0, label: "quick", trouble: "fails" }],
  );

  expect(lines[0]).toBe("slow");
});

test("a try whose end is refused says so", async () => {
  const { lines } = await tell(
    () => ({ one: (_, { finish }) => finish(async () => {}), two: idle }),
    [{ step: 0, label: "finish", trouble: "answer is lost" }],
  );

  expect(lines).toContain("finish, but its answer is lost");
  expect(lines).toContain(
    '"waiting" is not saved, because the job is over or somebody else has it',
  );
  expect(lines).not.toContain('"waiting" is saved');
});

test("a finish that throws by itself is in the story, whatever was planned for it", async () => {
  const { lines } = await tell(
    () => ({
      one: (_, { finish }) =>
        finish(async () => {
          throw new Error("no such order");
        }),
      two: idle,
    }),
    [{ step: 0, label: "finish", trouble: "fails" }],
  );

  expect(lines[0]).toBe('"done" is saved');
  expect(lines[1]).toBe('finish throws "no such order"');
});

test("a handler that takes its time does not make a slow answer quick", async () => {
  const { story } = await tellStory<
    typeof relay.tree,
    MemoryTransaction,
    World
  >(
    { tree: relay.tree, real: memory() },
    {
      tx: "real",
      world: createWorld,
      work: ({ quick, slow, next }) => ({
        one: async (_, { job: { attempt } }) => {
          await quick();
          // Longer than a moment, so it looks like one that waits for a lock.
          await wait(attempt > 1 ? 0 : 300);
          await slow();
          await next();
        },
        two: idle,
      }),
    },
    {
      planned: [{ step: 1, label: "slow", trouble: "takes too long" }],
      usual: 1,
      act: ({ jobs }) => jobs.one({ id: "1" }, { tx: "none" }),
      check: () => {},
    },
  );

  expect(story.lines).toEqual([
    "quick",
    "slow, but it takes too long",
    '"waiting" is saved',
    "quick",
    "slow",
    "next",
    '"done" is saved',
    "the slow worker gets its answer from slow",
    "next",
  ]);
});

// The second one is already at work for longer than a moment when its answer turns out to be slow.
test.each([0, 300])(
  "`act` may wait for a slow answer that a handler did not wait for, of a call that takes %i ms",
  async (time) => {
    const over = Promise.withResolvers<null>();
    const beside: Promise<void>[] = [];

    const { story } = await tellStory<
      typeof relay.tree,
      MemoryTransaction,
      World
    >(
      { tree: relay.tree, real: memory() },
      {
        tx: "real",
        world: () => ({
          ...createWorld(),
          slow: async () => {
            await wait(time);
          },
        }),
        work: ({ slow, next }) => ({
          one: async () => {
            const goOn = async () => {
              await wait(5);
              await slow();
              await next();
              over.resolve(null);
            };

            beside.push(goOn());
          },
          two: idle,
        }),
      },
      {
        planned: [{ step: 1, label: "slow", trouble: "takes too long" }],
        usual: 1,
        act: async ({ jobs, run }) => {
          await jobs.one({ id: "1" }, { tx: "none" });
          await run();
          await over.promise;
        },
        check: () => {},
      },
    );

    expect(story.lines).toEqual([
      '"done" is saved',
      "slow, but it takes too long",
      "the slow worker gets its answer from slow",
      "next",
    ]);
  },
);

test("a slow answer after a slow one takes its time, too", async () => {
  const lock = Promise.withResolvers<null>();

  const { story } = await tellStory<
    typeof relay.tree,
    MemoryTransaction,
    World
  >(
    { tree: relay.tree, real: memory() },
    {
      tx: "real",
      world: createWorld,
      work: ({ slow, next }) => ({
        one: async (_, { job: { attempt } }) => {
          if (attempt > 1) {
            await lock.promise;
          }

          await slow();
          lock.resolve(null);
          await next();
        },
        two: idle,
      }),
    },
    {
      planned: [
        { step: 0, label: "slow", trouble: "takes too long" },
        { step: 2, label: "next", trouble: "takes too long" },
      ],
      usual: 1,
      act: ({ jobs }) => jobs.one({ id: "1" }, { tx: "none" }),
      check: () => {},
    },
  );

  expect(story.lines).toEqual([
    "slow, but it takes too long",
    '"waiting" is saved',
    "the slow worker gets its answer from slow",
    "next, but it takes too long",
    "slow",
    "next",
    '"done" is saved',
    "the slow worker gets its answer from next",
  ]);
});
