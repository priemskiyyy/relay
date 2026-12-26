/**
 * Whom of a topic an event is about. `unknown` when it no longer says that, with the place that does not fit.
 *
 * @example
 * ```ts
 * const whom: Whom = { status: "known", ids: ["cus_1"] };
 * ```
 */
export type Whom =
  { status: "known"; ids: string[] } | { status: "unknown"; why: string };
