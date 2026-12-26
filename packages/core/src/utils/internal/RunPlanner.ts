import type { NamedJob } from "src/types/internal/NamedJob";
import type { RelayStore } from "src/types/RelayStore";
import { RUN_IS_KEPT } from "src/utils/constants/runIsKept";
import { getNextRun } from "src/utils/internal/getNextRun";

/** A machine with another version of the app may take a plan away, so it is made again. */
const PLAN_EVERY = 60_000;

/** Sees to it that the next run of every schedule waits in the store. */
export class RunPlanner {
  #store: Pick<RelayStore<never>, "now" | "plan">;
  #planned = new Map<string, { at: number; seen: number }>();

  constructor(store: Pick<RelayStore<never>, "now" | "plan">) {
    this.#store = store;
  }

  plan = async (jobs: NamedJob[]) => {
    const schedules = jobs.flatMap((job) => {
      if (job.type !== "schedule") {
        return [];
      }

      return [job];
    });

    if (schedules.length === 0) {
      return;
    }

    const now = await this.#store.now();

    for (const { name, when } of schedules) {
      const { at, seen } = this.#planned.get(name) ?? { at: now, seen: 0 };
      const isStillNext = at > now;

      if (isStillNext && now - seen < PLAN_EVERY) {
        continue;
      }

      await this.#keepPlan(name, now);

      const next = isStillNext ? at : getNextRun(when, now);

      await this.#store.plan({ task: name, at: next });
      this.#planned.set(name, { at: next, seen: now });
    }
  };

  /** The time of a run has come. Is its plan gone, then it is made again now. Otherwise the store knows its key, also when it is done, and nothing happens. */
  #keepPlan = async (name: string, now: number) => {
    const planned = this.#planned.get(name);

    if (planned === undefined || planned.at > now) {
      return;
    }

    // After that time the store may have forgotten that it was done.
    if (now - planned.at < RUN_IS_KEPT) {
      await this.#store.plan({ task: name, at: planned.at });
    }
  };
}
