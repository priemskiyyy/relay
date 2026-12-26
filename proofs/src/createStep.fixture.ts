import { gen } from "@anomaly/tear/pbt";
import type { Ending } from "src/types/Ending";
import type { Step } from "src/types/internal/Step";

/** Whole minutes only, so that often something ends exactly when somebody looks. */
const createMinutes = (min: number, max: number) =>
  gen.int({ min, max }).map((count) => count * 60_000);

const task = gen.constantFrom("new", "old", "mail");
const key = gen.constantFrom("k1", "k2", "k3");
const which = gen.int({ min: 0, max: 8 });

const isKept = gen.frequency([
  [4, gen.constant(true)],
  [1, gen.constant(false)],
]);

const order = gen
  .record({
    task,
    key: gen.option(key),
    until: gen.oneOf(
      gen.constantFrom("forever", "done", "started"),
      createMinutes(0, 4),
    ),
    lane: gen.constantFrom("", "a", "B"),
    wait: gen.option(createMinutes(0, 4)),
  })
  .map((one) => ({ ...one, was: one.task === "new" ? ["old"] : [] }));

const ending = gen.oneOf(
  gen.constant<Ending>({ kind: "DONE" }),
  gen.constant<Ending>({ kind: "STOPPED", reason: "no" }),
  gen
    .record({ in: createMinutes(0, 2), isTryBack: gen.bool() })
    .map((one): Ending => ({ kind: "WAITING", reason: "later", ...one })),
);

const add = gen
  .record({ orders: gen.array(order, { minLength: 1, maxLength: 4 }), isKept })
  .map((one): Step => ({ kind: "add", ...one }));

const take = gen
  .record({
    task: gen.oneOf(task, gen.constant("tick")),
    lease: createMinutes(1, 3),
    perLane: gen.option(gen.int({ min: 1, max: 2 })),
  })
  .map((one): Step => ({ kind: "take", ...one }));

const end = gen
  .record({ which, ending, isKept })
  .map((one): Step => ({ kind: "end", ...one }));

const pass = gen
  .record({ time: createMinutes(1, 5) })
  .map((one): Step => ({ kind: "pass", ...one }));

const cancel = gen
  .record({
    tasks: gen.oneOf(
      gen.constant<string[]>(["mail"]),
      gen.constant<string[]>(["new", "old"]),
    ),
    key,
    isKept,
  })
  .map((one): Step => ({ kind: "cancel", ...one }));

const replay = gen
  .record({ task, which: gen.option(which) })
  .map((one): Step => ({ kind: "replay", ...one }));

const dismiss = gen
  .record({ task, which: gen.option(which) })
  .map((one): Step => ({ kind: "dismiss", ...one }));

const plan = gen
  .record({ task: gen.constant("tick"), after: createMinutes(0, 40) })
  .map((one): Step => ({ kind: "plan", ...one }));

const forget = gen
  .record({ age: createMinutes(0, 9) })
  .map((one): Step => ({ kind: "forget", ...one }));

/** Anything that can happen to a store. */
export const step = gen.frequency<Step>([
  [4, add],
  [4, take],
  [4, end],
  [2, pass],
  [1, cancel],
  [1, replay],
  [1, dismiss],
  [1, plan],
  [1, forget],
  [1, gen.constant<Step>({ kind: "rename", from: "old", to: "new" })],
]);
