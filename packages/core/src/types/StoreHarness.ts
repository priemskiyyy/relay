import type { Duration } from "src/types/Duration";
import type { RelayStore } from "src/types/RelayStore";

/**
 * An empty store and what `testRelayStore` has to do around it.
 *
 * @example
 * ```ts
 * const store = memory();
 * const harness: StoreHarness<MemoryTransaction> = {
 *   store,
 *   pass: async (time) => store.advance(time),
 *   write,
 *   written,
 * };
 * ```
 */
export type StoreHarness<Transaction> = {
  store: RelayStore<Transaction>;
  /** Lets this time pass in the store. */
  pass: (time: Duration) => Promise<void>;
  /** Writes a row of an app in this transaction. */
  write: (transaction: Transaction, text: string) => Promise<void>;
  /** The rows of the app, as somebody outside of every transaction sees them. */
  written: () => Promise<string[]>;
};
