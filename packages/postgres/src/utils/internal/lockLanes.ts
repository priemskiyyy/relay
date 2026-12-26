import type { Driver } from "src/types/Driver";
import { readColumn } from "src/utils/internal/readColumn";

/** One worker at a time counts what runs in a limited lane. The lock is over with the transaction, and who does not get it leaves the lane to the others. */
export const lockLanes = async <Transaction>(
  driver: Driver<Transaction>,
  { task, lanes }: { task: string; lanes: string[] },
  transaction: Transaction,
) => {
  const rows = await driver.query(
    `select lane from json_array_elements_text($2::text::json) as mine(lane)
    where pg_try_advisory_xact_lock(hashtextextended('relay:' || $1::text || ':' || lane, 0))`,
    [task, JSON.stringify(lanes)],
    transaction,
  );

  return rows.map((row) => readColumn.text(row, "lane"));
};
