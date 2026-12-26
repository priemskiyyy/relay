import type { Job, Ordered, Part, Schedule } from "@priemskiyyy/relay";
import type { Effect } from "effect";
import type { EffectCall } from "src/types/EffectCall";
import type { EffectKept } from "src/types/EffectKept";

/**
 * The same tree as the jobs, with a call for each of them. What a part brings stays as it is, because it is called by a server and not by you.
 *
 * @example
 * ```ts
 * const jobs: EffectCalls<typeof tree, Transaction> = effect(relay, { tx }).jobs;
 * ```
 */
export type EffectCalls<T, Transaction> = T extends Schedule
  ? EffectKept & {
      /** One run right away, besides the ones that are planned. */
      now: () => Effect.Effect<Ordered>;
    }
  : T extends Job<infer Input, unknown, infer IsUnique>
    ? EffectCall<Input, IsUnique, Transaction>
    : T extends Part<unknown, infer PartCalls>
      ? PartCalls & EffectKept
      : { [Name in keyof T]: EffectCalls<T[Name], Transaction> };
