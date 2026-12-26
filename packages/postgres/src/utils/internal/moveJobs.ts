import type { Driver } from "src/types/Driver";
import { sql } from "src/utils/internal/sql";

/** So many at once when all are moved, so that nobody waits for long. */
const BATCH = 1_000;

// Two texts, because PostgreSQL finds no index for "all of them, or those with these keys".
const WHICH = {
  keys: "task = $1 and key = any(array(select json_array_elements_text($3::text::json)))",
  // The order makes it walk through that index, and not each time past all that were moved before. The name is asked for twice, because somebody can move the job in between.
  all: `${sql.taskOfOne} = $1 and id = any(array(select id from jobs where task = $1 order by key limit ${BATCH}))`,
};

/**
 * Gives jobs their new name, those with these keys or the first of all, and says how many.
 *
 * Under the new name a key can be there already. Then a job that waits is the same order and goes away, and any other one goes on without its key.
 */
export const moveJobs = async <Transaction>(
  driver: Driver<Transaction>,
  { from, to, keys }: { from: string; to: string; keys: string[] | null },
  transaction: Transaction | null,
) => {
  const values = [from, to, ...(keys === null ? [] : [JSON.stringify(keys)])];
  const isWanted = keys === null ? WHICH.all : WHICH.keys;

  // Nobody waits here for a job that is just saved. The next time is in a minute.
  const wait = keys === null ? "skip locked" : "";

  // First those whose key is over, under both names, so that they are in nobody's way.
  const freed = await driver.query(
    `with wanted as materialized (
      select id, (select id from jobs as other where other.task = $2 and other.key = jobs.key limit 1) as other
      from jobs where ${isWanted}
    ), old as materialized (
      select id, task from jobs
      where ${sql.isKeyOver} and ${sql.taskOfOne} = any(array[$1, $2])
        and id = any(array(select id from wanted union all select other from wanted))
      order by ${sql.taskOfOne}, key for update ${wait}
    ), freed as (
      update jobs set key = null, task = $2 where id = any(array(select id from old))
    )
    select task from old`,
    values,
    transaction,
  );

  // A key that is over and still there is held by somebody. It tells no duplicate, so its order waits for the next time.
  // The limits of 1 make PostgreSQL look up each key. With `exists` it reads everything under the new name instead.
  const moved = await driver.query(
    `with old as materialized (
      select id, state,
        (select true from jobs as other where other.task = $2 and other.key = jobs.key limit 1) is not null as twice
      from jobs where ${isWanted} and (
        select true from jobs as held where held.task = $2 and held.key = jobs.key and ${sql.isKeyOver} limit 1
      ) is null
      order by key for update ${wait}
    ), gone as (
      delete from jobs
      where id = any(array(select id from old where twice and state = 'WAITING'))
      returning turn
    ), moved as (
      update jobs set task = $2, key = case when id = any(array(select id from old where twice)) then null else key end
      where id = any(array(select id from old where not twice or state <> 'WAITING'))
      returning turn
    )
    select turn from gone union all select turn from moved`,
    values,
    transaction,
  );

  return freed.filter((row) => row.task === from).length + moved.length;
};
