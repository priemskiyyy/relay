import type { Row } from "src/types/Row";

/**
 * What the store needs of a database client. For one that has no function here, write these two.
 *
 * @example
 * ```ts
 * const driver: Driver<Client> = {
 *   query: async (text, values, transaction) =>
 *     (await (transaction ?? client).run(text, values)).rows,
 *   transaction: (run) => client.transaction(run),
 * };
 * ```
 */
export type Driver<Transaction> = {
  /** Asks one question with `$1`, `$2` in it, in this transaction or in none. */
  query: (
    text: string,
    values: (string | number | null)[],
    transaction: Transaction | null,
  ) => Promise<Row[]>;
  /** Commits when `run` is done, and rolls back when it throws. */
  transaction: <Value>(
    run: (transaction: Transaction) => Promise<Value>,
  ) => Promise<Value>;
};
