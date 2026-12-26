import { joinStores } from "src/testing/simulation/joinStores";
import { retypeStore } from "src/testing/simulation/retypeStore";
import type { SimulationSetup } from "src/types/internal/SimulationSetup";
import type { MemoryStore } from "src/types/MemoryStore";
import type { RelayStore } from "src/types/RelayStore";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";

/** The jobs wait in memory in both. */
export const createSimulatedStore = <Transaction>(
  store: MemoryStore,
  {
    tx,
    real,
  }: {
    tx: SimulationSetup<never, Transaction, never>["tx"];
    real: RelayStore<Transaction>;
  },
): RelayStore<Transaction> => {
  if (tx === "real") {
    return joinStores(store, real);
  }

  if (tx === "memory" || tx === undefined) {
    return retypeStore<Transaction>(store);
  }

  return assertUnreachable(tx);
};
