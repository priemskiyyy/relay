import type { Ask } from "src/types/internal/Ask";
import type { Count } from "src/types/internal/Count";
import { readColumn } from "src/utils/internal/readColumn";

const IS_LOST = "state = 'RUNNING' and leased_until < now()";
const IS_DUE = `(state = 'WAITING' and run_at <= now() or ${IS_LOST})`;

/** What `forget({ after: "30d" })` would remove. */
const IS_OLD = `state = 'DONE' and ended_at < now() - interval '30 days' and (
  key is null
  or case when until ~ '^[0-9]' then ended_at + until::float8 * interval '1 millisecond' <= now() else false end
)`;

/** Counts all jobs by the name that is stored, in one walk through the table. One whose worker is gone waits. */
export const countJobs = async (ask: Ask) => {
  const rows = await ask(
    `select task,
      (count(*) filter (where state = 'WAITING' or ${IS_LOST}))::int as waiting,
      (count(*) filter (where ${IS_DUE}))::int as due,
      coalesce(extract(epoch from now() - min(coalesce(leased_until, run_at)) filter (where ${IS_DUE})) * 1000, 0)::float8 as late,
      (count(*) filter (where state = 'RUNNING' and leased_until >= now()))::int as running,
      (count(*) filter (where ended_at > now() - interval '1 minute'))::int as ended,
      (count(*) filter (where state = 'STOPPED'))::int as failed,
      (count(*) filter (where ${IS_OLD}))::int as old
    from jobs group by task order by task`,
    [],
  );

  return rows.map((row): { task: string; count: Count } => ({
    task: readColumn.text(row, "task"),
    count: {
      waiting: readColumn.number(row, "waiting"),
      due: readColumn.number(row, "due"),
      late: readColumn.number(row, "late"),
      running: readColumn.number(row, "running"),
      ended: readColumn.number(row, "ended"),
      failed: readColumn.number(row, "failed"),
      old: readColumn.number(row, "old"),
    },
  }));
};
