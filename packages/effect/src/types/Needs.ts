import type { Effect, Scope } from "effect";

/**
 * The services that these handlers need, and no scope, because each try has its own.
 *
 * @example
 * ```ts
 * type Services = Needs<typeof work>;
 * ```
 */
export type Needs<Handlers> = Handlers extends (
  ...given: never
) => Effect.Effect<unknown, unknown, infer Needed>
  ? Exclude<Needed, Scope.Scope>
  : // A class of handlers may keep a text or a list beside them, and these need nothing.
    Handlers extends object
    ? Handlers extends Iterable<unknown>
      ? never
      : { [Name in keyof Handlers]: Needs<Handlers[Name]> }[keyof Handlers]
    : never;
