import type { Taken } from "src/types/Taken";

/**
 * A job as it lies in the store.
 *
 * @example
 * ```ts
 * const [waiting]: StoredJob[] = await store.list({ task, state: "WAITING" });
 * ```
 */
export type StoredJob = Taken & {
  state: "WAITING" | "RUNNING" | "DONE" | "STOPPED";
  reason: string | null;
  /** When it was over, by the clock of the store in milliseconds, and `null` while it is not. */
  ended: number | null;
};
