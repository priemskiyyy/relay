import type { Kysely, Transaction } from "kysely";
import { CompiledQuery } from "kysely";
import { assertClient } from "src/utils/internal/assertClient";
import { assertUsable } from "src/utils/internal/assertUsable";
import { createStore } from "src/utils/internal/createStore";

/**
 * Keeps jobs in the table `jobs`, with your Kysely. A transaction is the one of `db.transaction().execute`.
 *
 * @example
 * ```ts
 * const store = kysely({ db: new Kysely<Database>({ dialect }) });
 * ```
 */
export const kysely = <Database>({ db }: { db: Kysely<Database> }) =>
  createStore<Transaction<Database>>({
    query: async (text, values, transaction) => {
      const client = transaction ?? db;

      assertClient(client, "executeQuery");

      // A plugin of the app may give the columns other names, or read a text as JSON.
      const { rows } = await client
        .withoutPlugins()
        .executeQuery<object>(CompiledQuery.raw(text, values));

      return rows.map((row) => ({ ...row }));
    },
    transaction: (run) =>
      db.transaction().execute(async (transaction) => {
        const answer = await run(transaction);

        await assertUsable((text) =>
          transaction.executeQuery(CompiledQuery.raw(text)),
        );

        return answer;
      }),
  });
