import type { Effect } from "effect";

export type LooseEffectList = (
  asked: unknown,
) => Effect.Effect<
  Iterable<unknown> | AsyncIterable<unknown>,
  unknown,
  unknown
>;
