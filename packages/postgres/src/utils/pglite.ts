import type { PgAsk } from "src/types/internal/PgAsk";
import type { PgliteClient } from "src/types/PgliteClient";
import { askPg } from "src/utils/internal/askPg";
import { assertUsable } from "src/utils/internal/assertUsable";
import { createStore } from "src/utils/internal/createStore";
import { keepAnswer } from "src/utils/internal/keepAnswer";

/**
 * Keeps jobs in the table `jobs` of a PGlite, which is a PostgreSQL in your own process. It has one connection, so inside a transaction use only `tx`.
 *
 * @example
 * ```ts
 * const store = pglite({ db: new PGlite("./data") });
 * ```
 */
export const pglite = <Transaction extends PgAsk>({
  db,
}: {
  db: PgliteClient<Transaction>;
}) =>
  createStore<Transaction>({
    query: (text, values, transaction) =>
      askPg(transaction ?? db, text, values),
    transaction: (run) =>
      keepAnswer(
        (work) => db.transaction(work),
        async (transaction: Transaction) => {
          const answer = await run(transaction);

          await assertUsable((text) => transaction.query(text, []));

          return answer;
        },
      ),
  });
