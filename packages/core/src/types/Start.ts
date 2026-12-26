/**
 * When a job may start. `wait` is in milliseconds, and the store adds it to its own time.
 *
 * @example
 * ```ts
 * const start: Start = { kind: "in", wait: 60_000 };
 * ```
 */
export type Start =
  { kind: "now" } | { kind: "at"; time: number } | { kind: "in"; wait: number };
