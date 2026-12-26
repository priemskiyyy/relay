import type { Calls } from "src/types/Calls";
import type { Duration } from "src/types/Duration";
import type { Handlers } from "src/types/Handlers";
import type { NamedJob } from "src/types/internal/NamedJob";
import type { RelayStore } from "src/types/RelayStore";
import type { Tree } from "src/types/Tree";
import type { Worker } from "src/types/Worker";
import type { WorkerOptions } from "src/types/WorkerOptions";
import { createCalls } from "src/utils/internal/createCalls";
import { JobWorker } from "src/utils/internal/JobWorker";
import { listJobs } from "src/utils/internal/listJobs";
import { listWork } from "src/utils/internal/listWork";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";

/**
 * Jobs in a store. To order one costs a row, and `worker` does the work, here or on another machine.
 *
 * @example
 * ```ts
 * export const relay = new Relay({
 *   store: postgres({ sql }),
 *   jobs: { billing, photos },
 * });
 *
 * await relay.jobs.billing.sendInvoice({ order }, { tx });
 * ```
 */
export class Relay<const T extends Tree, Transaction> {
  /** Order work: `relay.jobs.billing.sendInvoice({ order }, { tx })`. */
  jobs: Calls<T, Transaction>;
  /** The jobs as they were given. */
  tree: T;
  /** For the commands of `@priemskiyyy/relay-cli`. */
  "~relay": { store: RelayStore<Transaction>; jobs: NamedJob[] };
  #store: RelayStore<Transaction>;
  #names: Set<string>;

  constructor({ store, jobs }: { store: RelayStore<Transaction>; jobs: T }) {
    const named = listJobs(jobs);

    this["~relay"] = { store, jobs: named };
    this.#names = new Set(
      named.flatMap(({ name, rules }) => [name, ...rules.was]),
    );
    this.#store = store;
    this.tree = jobs;
    this.jobs = createCalls(store, jobs);
  }

  /** The same jobs in another store. */
  over = <Other>(store: RelayStore<Other>) =>
    new Relay<T, Other>({ store, jobs: this.tree });

  /** Does the work: one handler for each job, in the same tree. Nothing runs before `start` or `drain`. */
  worker = (
    handlers: Handlers<T, Transaction>,
    options: WorkerOptions = {},
  ): Worker<keyof T & string> =>
    new JobWorker(
      this.#store,
      listWork(this.tree, handlers, this.#store),
      options,
    );

  /** What waits and nobody here does: a job that was removed, or renamed without `was`. */
  orphans = async () => {
    const waiting = await this.#store.waiting();

    return waiting.filter(({ task }) => !this.#names.has(task));
  };

  /** Removes what was done longer ago than this, and no longer tells a duplicate. Says how many. */
  forget = async ({ after }: { after: Duration }) => {
    const now = await this.#store.now();

    return this.#store.forget({ before: now - toMilliseconds(after) });
  };
}
