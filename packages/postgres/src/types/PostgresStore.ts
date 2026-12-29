import type { RelayStore } from "@priemskiyyy/relay";
import type { Driver } from "src/types/Driver";

/**
 * Where jobs wait in PostgreSQL. It is a `Driver`, too: with `query` and `transaction` a library keeps a table of its own beside `jobs`, over every client that Relay knows.
 *
 * @example
 * ```ts
 * const createStock = <Transaction>(store: PostgresStore<Transaction>) => ({
 *   take: (item: string, { tx }: { tx: Transaction }) =>
 *     store.query("update stock set count = count - 1 where item = $1", [item], tx),
 * });
 * ```
 */
export type PostgresStore<Transaction> = RelayStore<Transaction> &
  Pick<Driver<Transaction>, "query">;
