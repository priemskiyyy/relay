import type { Handlers } from "src/types/Handlers";
import type { Relay } from "src/utils/Relay";

/**
 * What a worker of this Relay is given.
 *
 * @example
 * ```ts
 * export type Work = WorkOf<typeof relay>;
 * ```
 */
export type WorkOf<R> =
  R extends Relay<infer T, infer Transaction>
    ? Handlers<T, Transaction>
    : never;
