import type { Driver } from "src/types/Driver";
import { readColumn } from "src/utils/internal/readColumn";
import { sql } from "src/utils/internal/sql";

/** So many at once, so that no transaction is long. */
const BATCH = 10_000;

const BEFORE_ALL = "00000000-0000-0000-0000-000000000000";

/** Walks through the jobs by their ids, and removes those that are done and tell no duplicate any more. */
export const forgetJobs = async <Transaction>(
  driver: Driver<Transaction>,
  before: number,
) => {
  let total = 0;
  let last = BEFORE_ALL;

  for (;;) {
    const [row] = await driver.query(
      `with old as materialized (
        select id from jobs
        where id > $2::text::uuid and state = 'DONE' and ended_at < to_timestamp($1::float8 / 1000)
          and (key is null or ${sql.isKeyOver})
        order by id limit ${BATCH} for update skip locked
      ), gone as (
        delete from jobs where id = any(array(select id from old)) returning id
      )
      select count(*)::int as count, coalesce(max(id::text collate "C"), $2::text) as last from gone`,
      [before, last],
      null,
    );

    if (row === undefined) {
      return total;
    }

    const count = readColumn.number(row, "count");

    total += count;
    last = readColumn.text(row, "last");

    if (count < BATCH) {
      return total;
    }
  }
};
