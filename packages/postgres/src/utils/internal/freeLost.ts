import type { Driver } from "src/types/Driver";
import { readColumn } from "src/utils/internal/readColumn";
import { sql } from "src/utils/internal/sql";

const IS_LAST = "attempt >= $2::int";

/** A job whose lease ran out waits again, or is stopped when that was its last try. Answers with the ids of the stopped ones. */
export const freeLost = async <Transaction>(
  driver: Driver<Transaction>,
  { task, most }: { task: string; most: number },
) => {
  const rows = await driver.query(
    `with lost as materialized (
      select id from jobs
      where task = $1 and ${sql.isLost}
      limit 100 for update skip locked
    )
    update jobs set
      state = case when ${IS_LAST} then 'STOPPED' else 'WAITING' end,
      reason = 'WORKER_LOST',
      key = case when ${IS_LAST} and until = 'done' then null else key end,
      ended_at = case when ${IS_LAST} then now() else null end,
      leased_until = null
    where id = any(array(select id from lost))
    returning id::text as id, state = 'STOPPED' as last`,
    [task, most],
    null,
  );

  // The name is one word, because a client may write `was_last` as `wasLast`.
  return rows.flatMap((row) => {
    if (readColumn.yes(row, "last")) {
      return [readColumn.text(row, "id")];
    }

    return [];
  });
};
