import type { Duration } from "src/types/Duration";

/**
 * Until when a second order of the same thing is the first one: until it starts, until it is done, for a time after it is done, or for good.
 *
 * @example
 * ```ts
 * const until: Until = "started";
 * ```
 */
export type Until = "started" | "done" | "forever" | Duration;
