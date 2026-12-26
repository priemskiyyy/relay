import type { Ask } from "src/types/internal/Ask";
import type { Job } from "src/types/internal/Job";
import { readColumn } from "src/utils/internal/readColumn";
import { toCount } from "src/utils/internal/toCount";
import { toLine } from "src/utils/internal/toLine";
import { toWords } from "src/utils/internal/toWords";

/** Also under a name of before, until a worker renames it. */
const IS_MEANT = "task in (select json_array_elements_text($1::text::json))";

/** Why a job that is due has not been taken yet. */
export const explainWaiting = async (
  ask: Ask,
  {
    job: {
      name,
      path: [group = name],
      rules,
    },
    found: { id, lane, starts },
  }: { job: Job; found: { id: string; lane: string; starts: number } },
) => {
  const [row = {}] = await ask(
    `with mine as (select run_at, id from jobs where id = $3::text::uuid)
    select
      (select count(*) from jobs where ${IS_MEANT} and state = 'RUNNING' and leased_until >= now())::int as running,
      (select count(*) from jobs where ${IS_MEANT} and state = 'RUNNING' and leased_until >= now() and lane = $2)::int as beside,
      (select count(*) from jobs, mine where ${IS_MEANT} and state = 'WAITING' and lane = $2 and (jobs.run_at, jobs.id) < (mine.run_at, mine.id))::int as before`,
    [JSON.stringify([name, ...rules.was]), lane, id],
  );

  const running = readColumn.number(row, "running");
  const beside = readColumn.number(row, "beside");
  const before = readColumn.number(row, "before");
  const time = toWords(-starts);

  if (rules.atOnce !== null && beside >= rules.atOnce) {
    return `was due ${time} ago, and its lane "${toLine(lane)}" is full: ${beside} of ${rules.atOnce} are running`;
  }

  if (running === 0) {
    return `was due ${time} ago, and none of its kind is running. Does a machine do \`${group}\`?`;
  }

  return `was due ${time} ago, and ${toCount(before)} in its lane are before it`;
};
