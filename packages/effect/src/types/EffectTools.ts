import type { Duration, Tools } from "@priemskiyyy/relay";
import type { Effect } from "effect";

/**
 * What a handler is given besides its input.
 *
 * @example
 * ```ts
 * const sendInvoice = ({ order }: Input, { job, finish }: EffectTools<Transaction>) =>
 *   Effect.gen(function* () {
 *     yield* (yield* Mail).send({ to: order.email, key: job.id });
 *     yield* finish(markSent(order.id));
 *   });
 * ```
 */
export type EffectTools<Transaction> = Pick<Tools<never>, "job" | "signal"> & {
  /** Saves your rows and the end of the job in one transaction, which this effect finds in its context. Both or neither. */
  finish: <Error, Needed>(
    save: Effect.Effect<unknown, Error, Needed>,
  ) => Effect.Effect<void, Error, Exclude<Needed, Transaction>>;
  /** Not wrong, only too early: ends this try, and costs no retry. */
  later: (wait: Duration) => Effect.Effect<never>;
  /** Trying again will not help: ends the job. It is kept, with the reason, until somebody replays or dismisses it. */
  fail: (reason: string) => Effect.Effect<never>;
};
