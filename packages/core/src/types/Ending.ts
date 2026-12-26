/**
 * How a try ended. `WAITING` is tried again after `in` milliseconds, and `isTryBack` says that this try does not count.
 *
 * @example
 * ```ts
 * const ending: Ending = { kind: "STOPPED", reason: "the order is gone" };
 * ```
 */
export type Ending =
  | { kind: "DONE" }
  | { kind: "WAITING"; in: number; reason: string; isTryBack: boolean }
  | { kind: "STOPPED"; reason: string };
