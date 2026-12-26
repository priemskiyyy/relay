import type { PgAsk } from "src/types/internal/PgAsk";

/**
 * What the store needs of a PGlite.
 *
 * @example
 * ```ts
 * const db: PgliteClient<Transaction> = new PGlite("./data");
 * ```
 */
export type PgliteClient<Transaction> = PgAsk & {
  transaction: (
    run: (transaction: Transaction) => Promise<void>,
  ) => Promise<unknown>;
};
