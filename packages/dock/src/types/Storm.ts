import type { AnyOrder } from "src/types/AnyOrder";

/**
 * What `storm` tells, and how much of it.
 *
 * @example
 * ```ts
 * const stories: Storm<App> = { events, check, stories: 500, seed: 7 };
 * ```
 */
export type Storm<App> = AnyOrder<App> & {
  /** How many. 100, if nobody says otherwise. */
  stories?: number;
  /** The same seed tells the same stories. 1, if nobody says otherwise. */
  seed?: number;
};
