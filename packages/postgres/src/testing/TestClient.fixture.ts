import type { PostgresStore } from "src/types/PostgresStore";

/** A client of one driver, as a test of the store uses it. */
export type TestClient<Transaction> = {
  /** Another store over the same table, as another machine would have it. */
  open: () => PostgresStore<Transaction>;
  /** Asks beside every transaction. */
  ask: (text: string) => Promise<object[]>;
  write: (transaction: Transaction, text: string) => Promise<unknown>;
  /** Asks inside of a transaction, in the words of SQL. */
  send: (transaction: Transaction, text: string) => Promise<unknown>;
  close: () => Promise<unknown>;
};
