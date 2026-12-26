import type { SQL } from "drizzle-orm";

/**
 * What the store needs of a Drizzle over PostgreSQL, whatever client is below it.
 *
 * @example
 * ```ts
 * const db: DrizzleDatabase<Transaction> = drizzle({ client: pool });
 * ```
 */
export type DrizzleDatabase<Transaction> = DrizzleAsk & {
  transaction: (
    run: (transaction: Transaction) => Promise<void>,
  ) => Promise<unknown>;
};

type DrizzleAsk = {
  execute: (query: SQL) => PromiseLike<object[] | { rows: object[] }>;
};
