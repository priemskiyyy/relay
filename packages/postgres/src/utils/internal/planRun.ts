import type { Driver } from "src/types/Driver";

/** How long a run of a schedule is remembered after it is done: 2 days. */
const RUN_IS_KEPT = "172800000";

/** Plans this run of a schedule, and takes away every other one that is still to come. */
export const planRun = <Transaction>(
  driver: Driver<Transaction>,
  { task, at }: { task: string; at: number },
) =>
  driver.transaction(async (transaction) => {
    // One at a time, or two machines with different schedules would not see what the other one plans. The lock itself is of the type `void`, which some clients cannot read.
    await driver.query(
      "select 1 as one from pg_advisory_xact_lock(hashtextextended('relay plan:' || $1::text, 0))",
      [task],
      transaction,
    );

    // A run that was taken before is no plan any more, but work that waits for its next try.
    await driver.query(
      `with old as (
        delete from jobs
        where task = $1 and state = 'WAITING' and turn = 0 and run_at > now() and key <> $2::text
      )
      insert into jobs (task, key, until, input, run_at)
      values ($1, $2::text, '${RUN_IS_KEPT}', json_build_object('at', $2::text::float8), to_timestamp($2::text::float8 / 1000))
      on conflict (task, key) do nothing`,
      [task, `${at}`],
      transaction,
    );
  });
