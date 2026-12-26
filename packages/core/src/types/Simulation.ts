import type { App } from "src/types/App";
import type { Attack } from "src/types/Attack";

/**
 * What `simulate` gives: the app, and a way to let everything go wrong in it.
 *
 * @example
 * ```ts
 * let app: Simulation<typeof tree, Transaction, World>;
 *
 * beforeEach(() => {
 *   app = simulate(relay, { world, work });
 * });
 * ```
 */
export type Simulation<T, Transaction, World> = App<T, Transaction, World> & {
  /**
   * Does `act` again and again, each time in a new world where something else goes wrong: a service fails, its answer is lost or comes too late, `finish` is not saved, or the worker dies. The shortest stories come first. It fails with the first one in which `check` fails, and says how many there were.
   *
   * No schedule runs by itself here. `act` can run one with `now`.
   */
  attack: (
    attack: Attack<T, Transaction, World>,
  ) => Promise<{ stories: number }>;
};
