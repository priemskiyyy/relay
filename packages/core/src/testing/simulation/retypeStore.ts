import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { RelayStore } from "src/types/RelayStore";

// The work is written for the transaction of your store, and is given one in memory here. Only the fakes look inside, and they are yours too.
export function retypeStore<Transaction>(
  store: RelayStore<MemoryTransaction>,
): RelayStore<Transaction>;

export function retypeStore(store: RelayStore<MemoryTransaction>): unknown {
  return store;
}
