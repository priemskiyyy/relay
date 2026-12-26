import type { Driver } from "src/types/Driver";
import { readColumn } from "src/utils/internal/readColumn";
import { sql } from "src/utils/internal/sql";

/** How many of the oldest jobs that are due are looked at. When there are fewer, these are all of them. */
const NEAR = 500;

/** How many lanes further on are looked at when there are more. */
const HOPS = 50;

type LanesAsked = { task: string; limit: number; perLane: number | null };

const hasRoom =
  "($3::int is null or (select count(*) from jobs as running where running.task = $1 and running.state = 'RUNNING' and running.lane = found.lane) < $3)";

/**
 * Finds the lanes whose turn it is. Each worker goes round the lanes on its own, from the one it served last.
 *
 * It costs the same whatever waits: it reads the oldest jobs that are due, and if there are too many to see every lane, it hops on through the index from lane to lane. A lane that waits for later is looked at and passed.
 */
export class LaneFinder<Transaction> {
  #driver: Driver<Transaction>;
  /** The last lane of each kind of job, or null at the end of a round. */
  #served = new Map<string, string | null>();

  constructor(driver: Driver<Transaction>) {
    this.#driver = driver;
  }

  find = async ({ task, limit, perLane }: LanesAsked) => {
    const served = this.#served.get(task) ?? null;
    // "" is the lane of a job that names none, and comes first.
    const isNext = served === null ? "lane >= $2" : "lane > $2";

    const rows = await this.#driver.query(
      `with recursive near as materialized (
        select lane from jobs where task = ${sql.task} and ${sql.isOldest} order by run_at limit ${NEAR}
      ), far as (
        select (
          select lane from jobs
          where task = ${sql.task} and state = 'WAITING' and ${isNext}
          order by lane limit 1
        ) as lane, 1 as step
        where (select count(*) from near) = ${NEAR}
        union all
        select (
          select next.lane from jobs as next
          where next.task = ${sql.task} and next.state = 'WAITING' and next.lane > far.lane
          order by next.lane limit 1
        ), step + 1
        from far where far.lane is not null and step < ${HOPS}
      )
      (
        select lane, true as far, lane is not null and ${hasRoom} and (
          select true from jobs
          where jobs.task = ${sql.task} and ${sql.isDue} and jobs.lane = found.lane
          order by run_at limit 1
        ) as ready
        from far as found order by step
      )
      union all
      (
        select lane, false, true
        from (select distinct lane, ${isNext} as next from near order by next desc, lane) as found
        where ${hasRoom} limit ${limit}
      )`,
      [task, served ?? "", perLane],
      null,
    );

    const isRound = rows.some((row) => readColumn.yes(row, "far"));
    const lanes = new Set<string>();
    let last = served;

    for (const row of rows) {
      if (lanes.size === limit) {
        break;
      }

      const lane = readColumn.textOrNull(row, "lane");

      // On a round, the oldest jobs only fill up what is left, and the round goes on from where it was.
      if (!isRound || readColumn.yes(row, "far")) {
        last = lane;
      }

      if (lane !== null && readColumn.yes(row, "ready")) {
        lanes.add(lane);
      }
    }

    this.#served.set(task, last);

    return [...lanes];
  };
}
