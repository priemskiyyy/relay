import { createInputError } from "src/utils/internal/createInputError";

/** What a store takes for the `tx` of an order. */
export const toTransaction = <Transaction>(
  name: string,
  tx: Transaction | "none",
) => {
  if (tx === "none") {
    return null;
  }

  // It does not compile, and would order outside of every transaction without a word.
  if (tx === undefined || tx === null) {
    throw createInputError(
      name,
      'there is no `tx`. Write "none" to order without one',
    );
  }

  return tx;
};
