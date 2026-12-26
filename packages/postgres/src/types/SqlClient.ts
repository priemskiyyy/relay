/**
 * What postgres.js and the SQL of Bun have in common.
 *
 * @example
 * ```ts
 * const sql: SqlClient<TransactionSql> = postgres(process.env.DATABASE_URL);
 * ```
 */
export type SqlClient<Transaction> = SqlAsk & {
  begin: {
    (run: (transaction: Transaction) => Promise<void>): PromiseLike<unknown>;
    // The clients have this one too, and TypeScript reads the type of a transaction from the last one.
    (
      options: string,
      run: (transaction: Transaction) => Promise<void>,
    ): PromiseLike<unknown>;
  };
};

type SqlAsk = {
  unsafe: (
    text: string,
    values: (string | number | null)[],
  ) => PromiseLike<Iterable<object>>;
};
