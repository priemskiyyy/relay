import type { Duration } from "@priemskiyyy/relay";

/**
 * What `anyOrder` tells, and what has to be true in the end.
 *
 * @example
 * ```ts
 * const stories: AnyOrder<App> = {
 *   events: { created, canceled },
 *   check: ({ world }) => expect(world.db.plan).toBe("free"),
 * };
 * ```
 */
export type AnyOrder<App> = {
  /** What was there before the first event. */
  before?: (app: App) => unknown;
  /** Each sends one, and its name stands in the story that fails. */
  events: { [name: string]: (app: App) => Promise<unknown> };
  /** Throws when something is wrong. */
  check: (app: App) => unknown;
  /** How long after a lost one it has to be right again. `"never"` leaves these stories out. 2 days, if nobody says otherwise. */
  lost?: Duration | "never";
};
