import { playHistory } from "src/testing/history/playHistory";
import type { Step } from "src/types/internal/Step";
import type { StoreHarness } from "src/types/StoreHarness";
import { test } from "vitest";

const MINUTE = 60_000;

const add = (wait: number | null): Step => ({
  kind: "add",
  isKept: true,
  orders: [{ task: "mail", key: "k1", until: MINUTE, lane: "", was: [], wait }],
});

const take: Step = { kind: "take", task: "mail", lease: MINUTE, perLane: null };

const done: Step = {
  kind: "end",
  which: 0,
  ending: { kind: "DONE" },
  isKept: true,
};

const pass = (time: number): Step => ({ kind: "pass", time });

/** One millisecond before, at the moment, and one after it. */
const around = (step: Step) => [
  pass(MINUTE - 1),
  step,
  pass(1),
  step,
  pass(1),
  step,
];

const HISTORIES: Record<string, Step[]> = {
  "a job is due": [add(MINUTE), ...around(take)],
  "a lease is over": [add(null), take, ...around(take)],
  "a key is over": [add(null), take, done, ...around(add(null))],
  "a job that is done is forgotten": [
    add(null),
    take,
    done,
    ...around({ kind: "forget", age: MINUTE }),
  ],
  "the run of a schedule is due": [
    { kind: "plan", task: "tick", after: MINUTE },
    ...around({ kind: "take", task: "tick", lease: MINUTE, perLane: null }),
  ],
};

/** The random histories hit such a moment now and then. These hit each of them every time. */
export const testMoments = <Transaction>(
  name: string,
  create: () => Promise<StoreHarness<Transaction>>,
) => {
  test.each(Object.entries(HISTORIES))(
    `${name}: the moment in which %s`,
    async (_, steps) => {
      await playHistory(create, steps);
    },
  );
};
