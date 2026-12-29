import type { DrizzleDatabase } from "src/types/DrizzleDatabase";
import { assertClient } from "src/utils/internal/assertClient";
import { assertUsable } from "src/utils/internal/assertUsable";
import { closeConnection } from "src/utils/internal/closeConnection";
import { createStore } from "src/utils/internal/createStore";
import { keepAnswer } from "src/utils/internal/keepAnswer";
import { lockSession } from "src/utils/internal/lockSession";
import { toDrizzle } from "src/utils/internal/toDrizzle";

type DrizzleAsk = Pick<DrizzleDatabase<never>, "execute">;

/**
 * Keeps jobs in the table `jobs`, with your Drizzle. A transaction is the one of `db.transaction`.
 *
 * @example
 * ```ts
 * const store = drizzle({ db: drizzleOrm({ client: pool }) });
 * ```
 */
export const drizzle = <Transaction extends DrizzleAsk>({
  db,
}: {
  db: DrizzleDatabase<Transaction>;
}) =>
  createStore<Transaction>({
    query: async (text, values, transaction) => {
      const client = transaction ?? db;

      assertClient(client, "execute");

      const answer = await client.execute(toDrizzle(text, values));
      const rows = Array.isArray(answer) ? answer : answer.rows;

      return rows.map((row) => ({ ...row }));
    },
    transaction: async (run) => {
      const trouble: { error: unknown }[] = [];

      const runOrClose = async (transaction: Transaction) => {
        const lock = lockSession(db, transaction);

        try {
          const answer = await run(transaction);

          await assertUsable((text) =>
            transaction.execute(toDrizzle(text, [])),
          );

          return answer;
        } catch (error) {
          trouble.push({ error });
          closeConnection(transaction);

          throw error;
        } finally {
          lock();
        }
      };

      try {
        return await keepAnswer((work) => db.transaction(work), runOrClose);
      } catch (error) {
        const [first = { error }] = trouble;

        // Drizzle cannot roll back on a closed connection, and that says nothing about what went wrong.
        throw first.error;
      }
    },
  });
