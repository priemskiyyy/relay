import type { Failed } from "src/types/Failed";

/**
 * What every kind of work can do with what failed for good.
 *
 * @example
 * ```ts
 * const kept: Kept = jobs.billing.sendInvoice;
 * ```
 */
export type Kept = {
  /** The first hundred that failed for good, the oldest first. */
  failed: () => Promise<Failed[]>;
  /** Puts one of them in line again, or without an id all of them. Says how many. */
  replay: (...which: [] | [id: string]) => Promise<number>;
  /** Nobody does this one any more, or without an id all of them. From then on it is like one that is done. Says how many. */
  dismiss: (...which: [] | [id: string]) => Promise<number>;
};
