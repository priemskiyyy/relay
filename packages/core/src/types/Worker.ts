import type { StartOptions } from "src/types/StartOptions";

/**
 * Does the work, on as many machines as you like. They need no knowledge of each other.
 *
 * @example
 * ```ts
 * const worker = relay.worker(work);
 *
 * worker.start();
 * process.once("SIGTERM", () => worker.stop());
 * ```
 */
export type Worker<Group extends string> = {
  start: (options?: StartOptions<Group>) => void;
  /** Takes nothing more, and waits for what is under way. */
  stop: () => Promise<void>;
  /** Works until nothing is due, and says how many tries that took. For tests, and for a machine that does not stay. */
  drain: () => Promise<number>;
};
