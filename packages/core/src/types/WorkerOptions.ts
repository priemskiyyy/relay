import type { Around } from "src/types/Around";
import type { OnError } from "src/types/OnError";

/**
 * What goes around the work of a worker.
 *
 * @example
 * ```ts
 * relay.worker(work, { onError: (error) => report(error) });
 * ```
 */
export type WorkerOptions = {
  around?: Around;
  /** Without it, trouble goes to `console.error`, and so does each job that failed for good. */
  onError?: OnError;
};
