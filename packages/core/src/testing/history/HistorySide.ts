import type { Step } from "src/types/internal/Step";
import type { Order } from "src/types/Order";
import type { StoredJob } from "src/types/StoredJob";
import type { StoreHarness } from "src/types/StoreHarness";
import type { Taken } from "src/types/Taken";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";

/** The kinds of jobs in a history. `old` is a name that `new` had before. */
const TASKS = ["new", "old", "mail", "tick"];

const STATES: StoredJob["state"][] = ["WAITING", "RUNNING", "DONE", "STOPPED"];
const UNDO = new Error("undo");

/** One of the two stores of a history. It does the steps, and tells what the store said in words that do not depend on its ids and its clock. */
export class HistorySide<Transaction> {
  #harness: StoreHarness<Transaction>;
  #start: number;
  #taken: Taken[] = [];
  #count = 0;

  constructor(harness: StoreHarness<Transaction>, start: number) {
    this.#harness = harness;
    this.#start = start;
  }

  play = async (step: Step): Promise<unknown> => {
    const { store, pass } = this.#harness;

    if (step.kind === "add") {
      const orders = step.orders.map(({ wait, ...order }) => {
        this.#count += 1;

        return {
          ...order,
          input: { count: this.#count },
          start: createStart(wait),
        };
      });

      return this.#inside(step, (tx) => store.add(orders, tx));
    }

    if (step.kind === "take") {
      const { task, lease, perLane } = step;
      const asked = { task, lease, perLane, limit: 100, most: 2 };
      const { taken, stopped } = await store.take(asked);
      const byId = Map.groupBy(taken, ({ lane }) => lane);

      // Which lane comes first is not the same in every store, but the order in a lane is.
      const lanes = [...byId.keys()].toSorted();
      const sorted = lanes.flatMap((lane) => byId.get(lane) ?? []);

      this.#taken.push(...sorted);

      return { taken: sorted.map(this.#describe), stopped: stopped.length };
    }

    if (step.kind === "end") {
      const taken = this.#pick(step.which);

      if (taken === undefined) {
        return "nothing to end";
      }

      return this.#inside(step, (tx) => store.end(taken, step.ending, tx));
    }

    if (step.kind === "cancel") {
      const { tasks, key } = step;

      return this.#inside(step, (tx) => store.cancel({ tasks, key }, tx));
    }

    if (step.kind === "replay") {
      return store.replay(this.#choose(step));
    }

    if (step.kind === "dismiss") {
      return store.dismiss(this.#choose(step));
    }

    if (step.kind === "rename") {
      return store.rename({ from: step.from, to: step.to });
    }

    if (step.kind === "plan") {
      return store.plan({ task: step.task, at: this.#start + step.after });
    }

    if (step.kind === "forget") {
      return store.forget({ before: (await store.now()) - step.age });
    }

    if (step.kind === "pass") {
      return pass(`${step.time}ms`);
    }

    return assertUnreachable(step);
  };

  /** Everything that can be seen from outside. */
  look = async () => {
    const { store, written } = this.#harness;
    const waiting = await store.waiting();
    const jobs: StoredJob[] = [];

    for (const task of TASKS) {
      for (const state of STATES) {
        jobs.push(...(await store.list({ task, state })));
      }
    }

    return {
      due: (await store.due(TASKS)).toSorted(),
      waiting: waiting.map(({ task, count }) => `${count} ${task}`).toSorted(),
      written: (await written()).length,
      jobs: jobs.map((job) => [
        job.state,
        job.reason,
        job.ended !== null,
        ...this.#describe(job),
      ]),
    };
  };

  /** Writes a row beside the work, so that both are kept or neither. */
  #inside = async <Value>(
    { isKept }: { isKept: boolean },
    run: (transaction: Transaction) => Promise<Value>,
  ) => {
    const said: { value?: Value } = {};

    try {
      await this.#harness.store.transaction(async (tx) => {
        await this.#harness.write(tx, "row");
        said.value = await run(tx);

        if (!isKept) {
          throw UNDO;
        }
      });
    } catch (error) {
      if (error !== UNDO) {
        throw error;
      }
    }

    return said.value;
  };

  #pick = (which: number) => this.#taken.at(-1 - which);

  /** One job that this side has taken before, or all of a kind. */
  #choose = ({ task, which }: { task: string; which: number | null }) => {
    if (which === null) {
      return { task, ids: null };
    }

    return { task, ids: [this.#pick(which)?.id ?? "none"] };
  };

  /** A run of a schedule is named by its time, which each store counts from its own start. */
  #describe = ({ task, key, lane, input, attempt, turn }: Taken) => {
    if (key !== null && /^\d{9,}$/.test(key)) {
      const after = Number.parseInt(key, 10) - this.#start;

      return [task, `after ${after}`, lane, attempt, turn];
    }

    return [task, key, lane, input, attempt, turn];
  };
}

const createStart = (wait: number | null): Order["start"] => {
  if (wait === null) {
    return { kind: "now" };
  }

  return { kind: "in", wait };
};
