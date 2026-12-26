import type { Driver } from "src/types/Driver";
import { sql } from "src/utils/internal/sql";
import { toTaken } from "src/utils/internal/toTaken";

type JobsAsked = {
  task: string;
  lanes: string[];
  limit: number;
  lease: number;
  perLane: number | null;
};

/** Takes the oldest jobs of these lanes, the first of each lane before the second of any. */
export const leaseJobs = async <Transaction>(
  driver: Driver<Transaction>,
  { task, lanes, limit, lease, perLane }: JobsAsked,
  transaction: Transaction | null,
) => {
  const share = Math.ceil(limit / lanes.length);
  const most = Math.min(share, perLane ?? share);

  // The limits are written into the question. PostgreSQL cannot see a parameter when it plans, guesses hundreds of thousands of rows, and compiles the question first, which takes longer than the answer.
  const rows = await driver.query(
    `with found as materialized (
      select job.id, job.run_at, row_number() over (partition by mine.lane order by job.run_at, job.id) as place, mine.room
      from (
        select lane, $3::int - (
          select count(*) from jobs as running
          where running.task = $1 and running.state = 'RUNNING' and running.lane = asked.lane
        ) as room
        from json_array_elements_text($2::text::json) as asked(lane)
        limit ${lanes.length}
      ) as mine
      cross join lateral (
        select id, run_at from jobs
        where task = ${sql.task} and ${sql.isDue} and jobs.lane = mine.lane
        order by run_at, id limit ${most} for update skip locked
      ) as job
    ), picked as materialized (
      select id, place from found
      where room is null or place <= room
      order by place, run_at, id limit ${limit}
    ), taken as (
      update jobs set
        state = 'RUNNING',
        attempt = attempt + 1,
        turn = turn + 1,
        key = case when until = 'started' then null else key end,
        leased_until = now() + $4::float8 * interval '1 millisecond'
      where jobs.id = any(array(select id from picked))
      returning ${sql.taken}, jobs.run_at
    )
    select taken.id, task, key, lane, input, attempt, turn
    from taken join picked on picked.id::text = taken.id
    order by place, run_at, taken.id collate "C"`,
    [task, JSON.stringify(lanes), perLane, lease],
    transaction,
  );

  return rows.map(toTaken);
};
