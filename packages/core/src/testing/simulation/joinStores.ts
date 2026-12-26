import type { MemoryStore } from "src/types/MemoryStore";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { RelayStore } from "src/types/RelayStore";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";

/** The jobs of the one in memory, whose time can pass, and the transactions of the real one. Both are kept, or neither: the one in memory ends last, and nothing can go wrong with it. */
export const joinStores = <Transaction>(
  store: MemoryStore,
  { transaction }: Pick<RelayStore<Transaction>, "transaction">,
): RelayStore<Transaction> => {
  const open = new Map<Transaction, MemoryTransaction>();

  const toMemory = (tx: Transaction | null) => {
    if (tx === null) {
      return null;
    }

    const mine = open.get(tx);

    if (mine === undefined) {
      throw createConfigurationError(
        'The simulation did not begin this `tx`, or it is over. In a simulation, order with the `tx` of `finish`, or with "none".',
      );
    }

    return mine;
  };

  return {
    ...store,
    transaction: (run) =>
      store.transaction((mine) =>
        transaction(async (tx) => {
          open.set(tx, mine);

          try {
            return await run(tx);
          } finally {
            open.delete(tx);
          }
        }),
      ),
    add: async (orders, tx) => store.add(orders, toMemory(tx)),
    cancel: async (which, tx) => store.cancel(which, toMemory(tx)),
    end: async (taken, ending, tx) => store.end(taken, ending, toMemory(tx)),
  };
};
