import type { Failed } from "@priemskiyyy/relay";
import type { Effect } from "effect";

/**
 * What every kind of work can do with what failed for good.
 *
 * @example
 * ```ts
 * const failed = yield* jobs.billing.sendInvoice.failed();
 * ```
 */
export type EffectKept = {
  /** The first hundred that failed for good, the oldest first. */
  failed: () => Effect.Effect<Failed[]>;
  /** Puts one of them in line again, or without an id all of them. Says how many. */
  replay: (...which: [] | [id: string]) => Effect.Effect<number>;
  /** Nobody does this one any more, or without an id all of them. From then on it is like one that is done. Says how many. */
  dismiss: (...which: [] | [id: string]) => Effect.Effect<number>;
};
