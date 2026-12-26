import { FIRST_JOB } from "src/testing/firstJob.fixture";
import { memory } from "src/testing/memory";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";

/** A job of a minute, so it is held for 65 seconds, and a database that is away when a job ends. */
const openOutage = async () => {
  const store = memory();
  const database = { isAway: true, asked: 0 };
  const runs: number[] = [];
  const heard: unknown[] = [];

  const relay = new Relay({
    store: {
      ...store,
      end: async (...given) => {
        database.asked += 1;

        if (database.isAway) {
          throw new Error("the database is away");
        }

        return store.end(...given);
      },
    },
    jobs: { mail: job({ input: z.object({}), timeout: "1m" }) },
  });

  const worker = relay.worker(
    {
      mail: async (_, { job: { attempt } }) => {
        runs.push(attempt);
      },
    },
    { onError: (error, what) => heard.push([String(error), what]) },
  );

  await relay.jobs.mail({}, { tx: "none" });

  return { store, database, runs, heard, worker };
};

const TROUBLE = [
  "Error: the database is away",
  { during: "run", job: { name: "mail", id: FIRST_JOB } },
];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("a database that is away for a moment while a job ends costs nothing", async () => {
  const { store, database, runs, heard, worker } = await openOutage();
  const drained = worker.drain();

  await vi.advanceTimersByTimeAsync(30_000);
  expect(await store.list({ task: "mail", state: "RUNNING" })).toHaveLength(1);

  database.isAway = false;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await drained).toBe(1);
  expect(await store.list({ task: "mail", state: "DONE" })).toHaveLength(1);

  await store.advanceTo("1h", worker.drain);
  expect(runs).toEqual([1]);
  // Once, and not again for each time that it asked.
  expect(heard).toEqual([TROUBLE]);
});

test("a database that stays away is asked less and less, until somebody else may have the job", async () => {
  const { store, database, runs, heard, worker } = await openOutage();
  const drained = worker.drain();

  await vi.advanceTimersByTimeAsync(55_000);
  expect(database.asked).toBeGreaterThan(5);
  expect(database.asked).toBeLessThan(15);

  await vi.advanceTimersByTimeAsync(10_000);
  expect(await drained).toBe(1);
  expect(heard).toEqual([TROUBLE]);

  const { asked } = database;

  await vi.advanceTimersByTimeAsync(60_000);
  expect(database.asked).toBe(asked);

  database.isAway = false;
  store.advance("66s");
  await worker.drain();
  expect(runs).toEqual([1, 2]);
  expect(await store.list({ task: "mail", state: "DONE" })).toHaveLength(1);
});

test("stop asks once more, and does not wait for a database that is away", async () => {
  const { store, database, worker } = await openOutage();

  worker.start();
  await vi.advanceTimersByTimeAsync(1_000);

  const { asked } = database;

  await worker.stop();
  expect(database.asked).toBe(asked + 1);
  expect(await store.list({ task: "mail", state: "RUNNING" })).toHaveLength(1);
});

test("the last question of stop is one that counts", async () => {
  const { store, database, worker } = await openOutage();

  worker.start();
  await vi.advanceTimersByTimeAsync(1_000);
  database.isAway = false;
  await worker.stop();

  expect(await store.list({ task: "mail", state: "DONE" })).toHaveLength(1);
});
