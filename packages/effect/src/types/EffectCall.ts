import type { Canceled, List, Ordered } from "@priemskiyyy/relay";
import type { Effect } from "effect";
import type { EffectKept } from "src/types/EffectKept";
import type { EffectOrderOptions } from "src/types/EffectOrderOptions";
import type { Asked } from "src/types/internal/Asked";
import type { NeededFor } from "src/types/internal/NeededFor";

/**
 * How a job is ordered. The order needs `Transaction` in its context, and does not run without it.
 *
 * @example
 * ```ts
 * yield* jobs.photos.resize.many(photos);
 * ```
 */
export type EffectCall<Input, IsUnique extends boolean, Transaction> = {
  <Tx extends "none" | undefined = undefined>(
    input: Input,
    options?: EffectOrderOptions<Tx>,
  ): Effect.Effect<Ordered, never, NeededFor<Tx, Transaction>>;
  /** Many at once. They are taken in the order given here. */
  many: <Tx extends "none" | undefined = undefined>(
    inputs: List<Input>,
    options?: EffectOrderOptions<Tx>,
  ) => Effect.Effect<Ordered[], never, NeededFor<Tx, Transaction>>;
} & EffectKept &
  (true extends IsUnique
    ? {
        /** Only while it has not started. */
        cancel: <Tx extends "none" | undefined = undefined>(
          input: Input,
          options?: Asked<Tx>,
        ) => Effect.Effect<Canceled, never, NeededFor<Tx, Transaction>>;
      }
    : unknown);
