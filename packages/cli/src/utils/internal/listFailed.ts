import type { Ask } from "src/types/internal/Ask";
import { readColumn } from "src/utils/internal/readColumn";

/** The jobs of this kind that failed for good, those with one reason and one name together, and the most common reason first. `text` has to stand in the reason. How many have this reason under any name is `count`, and `first` is the key or the id of the oldest one. */
export const listFailed = async (
  ask: Ask,
  { names, text }: { names: string[]; text: string },
) => {
  const rows = await ask(
    `with stopped as (
      select id, task, key, coalesce(reason, 'no reason') as reason from jobs
      where task in (select json_array_elements_text($1::text::json)) and state = 'STOPPED'
    ), failed as (
      select id, task, reason, count(*) over (partition by reason) as count,
        first_value(coalesce(key, id::text)) over (partition by reason order by id) as first
      from stopped where strpos(reason, $2) > 0
    )
    select task, reason, count::int as count, first, string_agg(id::text, ',') as ids from failed
    group by task, reason, count, first order by count desc, reason`,
    [JSON.stringify(names), text],
  );

  return rows.map((row) => ({
    task: readColumn.text(row, "task"),
    ids: readColumn.text(row, "ids").split(","),
    why: {
      reason: readColumn.text(row, "reason"),
      count: readColumn.number(row, "count"),
      first: readColumn.text(row, "first"),
    },
  }));
};
