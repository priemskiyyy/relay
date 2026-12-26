import type { Effect, Scope } from "effect";
import type { EffectTools } from "src/types/EffectTools";

/**
 * Does the work of one job. To succeed means done, to fail means try again. It has a scope of its own, which closes with the try. `Needed` are the services that it needs.
 *
 * @example
 * ```ts
 * const countAlbum: EffectHandler<{ album: string }, Transaction, Albums> = ({ album }) =>
 *   Effect.flatMap(Albums, ({ count }) => count(album));
 * ```
 */
export type EffectHandler<
  Input,
  Transaction,
  Needed = never,
  Extra = unknown,
> = (
  input: Input,
  tools: EffectTools<Transaction> & Extra,
) => Effect.Effect<unknown, unknown, Needed | Scope.Scope>;
