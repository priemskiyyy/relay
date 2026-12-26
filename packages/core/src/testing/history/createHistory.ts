import { createRandom } from "src/testing/history/createRandom";
import type { Ending } from "src/types/Ending";
import type { Step } from "src/types/internal/Step";
import type { StepOrder } from "src/types/internal/StepOrder";

const MINUTE = 60_000;
const TASKS = ["new", "old", "mail"];
const LANES = ["", "a", "B"];
const KEYS = ["k1", "k2", "k3"];

const ENDINGS: Ending[] = [
  { kind: "DONE" },
  { kind: "STOPPED", reason: "no" },
  { kind: "WAITING", reason: "later", in: 1.5 * MINUTE, isTryBack: true },
  { kind: "WAITING", reason: "again", in: 1.5 * MINUTE, isTryBack: false },
];

const UNTILS: StepOrder["until"][] = [
  "started",
  "done",
  "forever",
  4.5 * MINUTE,
];

/**
 * A history of a hundred things that happen to a store, always the same for the same seed.
 *
 * Time passes in whole minutes, and what waits does so for a half more, so a store whose clock goes on by itself says the same.
 */
export const createHistory = (seed: number): Step[] => {
  const { pick, pickNumber, isOneIn } = createRandom(seed);

  const createOrder = (): StepOrder => {
    const task = pick(TASKS);

    return {
      task,
      was: task === "new" ? ["old"] : [],
      key: isOneIn(4) ? null : pick(KEYS),
      until: pick(UNTILS),
      lane: pick(LANES),
      wait: isOneIn(3) ? (pickNumber(9) + 0.5) * MINUTE : null,
    };
  };

  const add = (): Step => ({
    kind: "add",
    orders: Array.from({ length: pickNumber(3) + 1 }, createOrder),
    isKept: !isOneIn(5),
  });

  const take = (): Step => ({
    kind: "take",
    task: pick([...TASKS, "tick"]),
    lease: 2.5 * MINUTE,
    perLane: pick([null, 1, 2]),
  });

  const end = (): Step => ({
    kind: "end",
    which: pickNumber(8),
    ending: pick(ENDINGS),
    isKept: !isOneIn(5),
  });

  const steps = [
    add,
    add,
    add,
    take,
    take,
    take,
    end,
    end,
    end,
    (): Step => ({
      kind: "cancel",
      tasks: pick([["mail"], ["new", "old"]]),
      key: pick(KEYS),
      isKept: !isOneIn(5),
    }),
    (): Step => ({
      kind: "replay",
      task: pick(TASKS),
      which: isOneIn(2) ? null : pickNumber(8),
    }),
    (): Step => ({
      kind: "dismiss",
      task: pick(TASKS),
      which: isOneIn(2) ? null : pickNumber(8),
    }),
    (): Step => ({ kind: "rename", from: "old", to: "new" }),
    (): Step => ({
      kind: "plan",
      task: "tick",
      after: (pickNumber(40) + 0.5) * MINUTE,
    }),
    (): Step => ({ kind: "forget", age: (pickNumber(9) + 0.5) * MINUTE }),
    (): Step => ({ kind: "pass", time: (pickNumber(6) + 1) * MINUTE }),
    (): Step => ({ kind: "pass", time: MINUTE }),
  ];

  return Array.from({ length: 60 }, () => pick(steps)());
};
