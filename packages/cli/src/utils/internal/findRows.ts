import type { Ask } from "src/types/internal/Ask";
import type { FoundJob } from "src/types/internal/FoundJob";
import type { Row } from "src/types/internal/Row";
import { readColumn } from "src/utils/internal/readColumn";

const ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;

const toId = (which: string) => {
  if (ID.test(which)) {
    return which;
  }

  return null;
};

const fromNow = (column: string) =>
  `(extract(epoch from ${column} - now()) * 1000)::float8`;

const toFound = (row: Row): FoundJob => {
  const state = readColumn.text(row, "state");
  const at = readColumn.number(row, "at");

  const job = {
    id: readColumn.text(row, "id"),
    task: readColumn.text(row, "task"),
    key: readColumn.textOrNull(row, "key"),
    lane: readColumn.text(row, "lane"),
    attempt: readColumn.number(row, "attempt"),
    reason: readColumn.textOrNull(row, "reason"),
  };

  if (state === "WAITING") {
    return { ...job, state, starts: at };
  }

  if (state === "RUNNING") {
    return { ...job, state, ends: at };
  }

  if (state === "DONE" || state === "STOPPED") {
    return { ...job, state, ended: at };
  }

  throw new Error(`The table has a job with the state ${state}.`);
};

/** The jobs of this kind with this key or this id. There can be two, when the key of one is the id of another. */
export const findRows = async (
  ask: Ask,
  { names, which }: { names: string[]; which: string },
) => {
  const rows = await ask(
    `select id::text as id, task, key, lane, state, attempt, reason,
      case state
        when 'WAITING' then ${fromNow("run_at")}
        when 'RUNNING' then ${fromNow("leased_until")}
        else ${fromNow("ended_at")}
      end as at
    from jobs
    where task in (select json_array_elements_text($1::text::json)) and (key = $2 or jobs.id = $3::text::uuid)
    order by jobs.id`,
    [JSON.stringify(names), which, toId(which)],
  );

  return rows.map(toFound);
};
