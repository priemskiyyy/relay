import type { StoreHarness } from "src/types/StoreHarness";

/** Registers one law of a store, and gives its check an empty one. `beside` means that it does something while a transaction is open, which a store with one connection cannot. */
export type RegisterLaw<Transaction> = (
  name: string,
  check: (harness: StoreHarness<Transaction>) => Promise<void>,
  options?: { beside: boolean },
) => void;
