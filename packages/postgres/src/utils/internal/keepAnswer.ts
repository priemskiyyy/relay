import { lockTransaction } from "src/utils/internal/lockTransaction";

/** Gives back what `run` answered, and lets nobody use its transaction after that. The types of a client often say something else about the answer of a transaction. */
export const keepAnswer = async <Transaction extends object, Value>(
  begin: (
    run: (transaction: Transaction) => Promise<void>,
  ) => PromiseLike<unknown>,
  run: (transaction: Transaction) => Promise<Value>,
) => {
  const kept: { answer?: { value: Value } } = {};

  await begin(async (own) => {
    const { transaction, lock, assertWhole } = lockTransaction(own);

    try {
      const value = await run(transaction);

      assertWhole();
      kept.answer = { value };
    } finally {
      lock();
    }
  });

  if (kept.answer === undefined) {
    throw new Error("The transaction ended before its work was done.");
  }

  return kept.answer.value;
};
