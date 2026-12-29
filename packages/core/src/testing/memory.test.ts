import { createMemoryHarness } from "src/testing/createMemoryHarness";
import { memory } from "src/testing/memory";
import { testRelayStore } from "src/testing/testRelayStore";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { expect, test, vi } from "vitest";
import { z } from "zod";

testRelayStore({ test, create: createMemoryHarness });

test("work that never ends lets the clock of a test go on", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { again: job({ input: z.object({}) }) },
  });

  const worker = relay.worker({
    again: async (_, { later }) => {
      later("0s");
    },
  });

  await relay.jobs.again({}, { tx: "none" });

  const stopping = new Promise<void>((resolve) => {
    setTimeout(() => {
      resolve(worker.stop());
    }, 5);
  });

  expect(await worker.drain()).toBeGreaterThan(0);
  await stopping;
});

test("it needs no timer for that, because a test may hold them", async () => {
  vi.useFakeTimers();

  const relay = new Relay({
    store: memory(),
    jobs: { count: job({ input: z.object({ left: z.number() }) }) },
  });

  const worker = relay.worker({
    count: async ({ left }) => {
      if (left > 0) {
        await relay.jobs.count({ left: left - 1 }, { tx: "none" });
      }
    },
  });

  await relay.jobs.count({ left: 1_000 }, { tx: "none" });

  expect(await worker.drain()).toBe(1_001);
  vi.useRealTimers();
});

test("to take one job, the store looks through all of them equally often, however many wait", async () => {
  const countLooks = async (waiting: number) => {
    const store = memory();

    const relay = new Relay({
      store,
      jobs: {
        mail: job({
          input: z.object({ to: z.number() }),
          lane: { by: ({ to }) => `${to}`, atOnce: 1 },
        }),
      },
    });

    await relay.jobs.mail.many(
      Array.from({ length: waiting }, (_, to) => ({ to })),
      { tx: "none" },
    );

    // Whoever looks through all jobs walks once over a map.
    const walk = vi.spyOn(Map.prototype, "values");

    const { taken } = await store.take({
      task: "mail",
      limit: 1,
      lease: 1_000,
      most: 1,
      perLane: 1,
    });

    expect(taken).toHaveLength(1);

    const { length } = walk.mock.calls;

    walk.mockRestore();

    return length;
  };

  expect(await countLooks(50)).toBe(await countLooks(5));
});

test("thousands of jobs are no reason to wait, because a stress test has as many", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: {
      mail: job({
        input: z.object({ to: z.number() }),
        unique: { by: ({ to }) => `${to}`, until: "forever" },
        lane: { by: ({ to }) => `${to % 10}`, atOnce: 5 },
      }),
    },
  });

  const all = Array.from({ length: 2_000 }, (_, to) => ({ to }));

  await relay.jobs.mail.many(all, { tx: "none" });
  await relay.jobs.mail.many(all, { tx: "none" });
  await Promise.all(all.map((one) => relay.jobs.mail(one, { tx: "none" })));

  expect(await relay.worker({ mail: async () => {} }).drain()).toBe(2_000);
});

test("an order in a transaction that is over is an error, also without a key", async () => {
  const store = memory();

  const relay = new Relay({
    store,
    jobs: { mail: job({ input: z.object({}) }) },
  });

  const over: MemoryTransaction[] = [];

  await store.transaction(async (tx) => {
    over.push(tx);
  });

  for (const tx of over) {
    await expect(relay.jobs.mail({}, { tx })).rejects.toThrow(
      "This transaction is over.",
    );
  }

  expect(over).toHaveLength(1);
  expect(await store.waiting()).toEqual([]);
});

test("a row that comes when its transaction is over is taken back and refused", async () => {
  const store = memory();
  const rows: string[] = [];
  const opened: MemoryTransaction[] = [];

  const save = (tx: MemoryTransaction, row: string) => {
    rows.push(row);
    tx.undo.push(() => rows.pop());
  };

  await store.transaction(async (tx) => {
    opened.push(tx);
    save(tx, "saved");
  });

  await expect(
    store.transaction(async (tx) => {
      opened.push(tx);
      save(tx, "undone");
      throw new Error("no");
    }),
  ).rejects.toThrow("no");

  for (const tx of opened) {
    expect(() => {
      save(tx, "late");
    }).toThrow("This transaction is over");
  }

  expect(rows).toEqual(["saved"]);
});
