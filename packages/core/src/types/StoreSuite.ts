import type { StoreHarness } from "src/types/StoreHarness";

/**
 * How `testRelayStore` is run. `test` is the one of your test runner, so Relay imports none.
 *
 * @example
 * ```ts
 * const suite: StoreSuite<MemoryTransaction> = { test, create };
 * ```
 */
export type StoreSuite<Transaction> = {
  test: (name: string, run: () => Promise<void>) => void;
  /** Makes an empty store for one test. */
  create: () => Promise<StoreHarness<Transaction>>;
  /** The store has one connection, so nothing can happen while a transaction is open. Then the laws about that are left out. */
  hasOneConnection?: boolean;
};
