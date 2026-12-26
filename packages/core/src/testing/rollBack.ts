import type { RelayStore } from "src/types/RelayStore";

const ROLLED_BACK = new Error("rolled back");

/** Does this in a transaction, and takes it back. */
export const rollBack = async <Transaction>(
  store: RelayStore<Transaction>,
  run: (transaction: Transaction) => Promise<void>,
) => {
  try {
    await store.transaction(async (transaction) => {
      await run(transaction);

      throw ROLLED_BACK;
    });
  } catch (error) {
    if (error !== ROLLED_BACK) {
      throw error;
    }
  }
};
