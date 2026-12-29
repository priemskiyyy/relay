import type { Driver } from "src/types/Driver";
import type { PostgresStore } from "src/types/PostgresStore";
import type { SqlClient } from "src/types/SqlClient";
import { assertClient } from "src/utils/internal/assertClient";
import { createStore } from "src/utils/internal/createStore";
import { keepAnswer } from "src/utils/internal/keepAnswer";

type SqlAsk = Pick<SqlClient<never>, "unsafe">;

/**
 * Keeps jobs in the table `jobs` of your PostgreSQL. `sql` is the client of postgres.js or of Bun. `/pg`, `/kysely`, `/drizzle` and `/pglite` have a function of their own, and `driver` is for any other client.
 *
 * @example
 * ```ts
 * import postgresjs from "postgres";
 *
 * const store = postgres({ sql: postgresjs(process.env.DATABASE_URL) });
 * ```
 */
export function postgres<Transaction>(options: {
  driver: Driver<Transaction>;
}): PostgresStore<Transaction>;

// The last one is the one that TypeScript talks about when a client fits neither.
export function postgres<Transaction extends SqlAsk>(options: {
  sql: SqlClient<Transaction>;
}): PostgresStore<Transaction>;

// Only with `sql` a transaction can ask a question itself, and the overloads say so.
export function postgres<Transaction extends SqlAsk>(
  options: { sql: SqlClient<Transaction> } | { driver: Driver<Transaction> },
): PostgresStore<Transaction> {
  if ("driver" in options) {
    return createStore(options.driver);
  }

  const { sql } = options;

  return createStore({
    query: async (text, values, transaction) => {
      const client = transaction ?? sql;

      assertClient(client, "unsafe");

      const rows = await client.unsafe(text, values);

      return Array.from(rows, (row) => ({ ...row }));
    },
    transaction: (run) => keepAnswer((work) => sql.begin(work), run),
  });
}
