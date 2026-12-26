import type { Calls } from "src/types/Calls";
import type { Duration } from "src/types/Duration";
import type { Receive } from "src/types/Receive";

/**
 * Your jobs and your work in a world of fakes, with a store in memory whose time you move.
 *
 * @example
 * ```ts
 * const check = ({ world }: App<typeof tree, Transaction, World>) => {
 *   expect(world.mail.sent.size).toBe(1);
 * };
 * ```
 */
export type App<T, Transaction, World> = {
  jobs: Calls<T, Transaction>;
  world: World;
  /** What a sender would send: signed, and through the same door. */
  receive: Receive<T>;
  /** Works until nothing is due, and says how much was done. */
  run: () => Promise<number>;
  /** Moves the time from one job that is due to the next, and works at each. */
  advance: (time: Duration) => Promise<void>;
};
