import type { Duration } from "@priemskiyyy/relay";

/**
 * What the tests of Dock need of a simulation.
 *
 * @example
 * ```ts
 * const app: TestApp = simulate(relay, { world, work });
 * ```
 */
export type TestApp = {
  run: () => Promise<number>;
  advance: (time: Duration) => Promise<void>;
};
