import type { Driver } from "src/types/Driver";
import { readColumn } from "src/utils/internal/readColumn";
import { sql } from "src/utils/internal/sql";

/** An id as the table gives it. Any other text is the id of nothing. */
const ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;

const CHANGES = {
  // A job that is not over has no end from which the time of its key counts.
  replay: "state = 'WAITING', attempt = 0, ended_at = null",
  dismiss: "state = 'DONE'",
};

type Asked = {
  task: string;
  ids: string[] | null;
  change: keyof typeof CHANGES;
};

const createCondition = ({ task, ids }: Asked) => {
  if (ids === null) {
    return { text: "state = 'STOPPED' and task = $1", values: [task] };
  }

  return {
    text: `state = 'STOPPED' and ${sql.taskOfOne} = $1 and id = any(array(select value::uuid from json_array_elements_text($2::text::json)))`,
    values: [task, JSON.stringify(ids.filter((id) => ID.test(id)))],
  };
};

/** Lets failed jobs of one kind start again, or be done as they are: these or all of them. Says how many. */
export const changeStopped = async <Transaction>(
  driver: Driver<Transaction>,
  asked: Asked,
) => {
  const { text, values } = createCondition(asked);
  const update = `update jobs set ${CHANGES[asked.change]} where state = 'STOPPED'`;

  const free = await driver.query(
    `${update} and id = any(array(
      select id from jobs where ${text} for update skip locked
    )) returning turn`,
    values,
    null,
  );

  const held = await driver.query(
    `select id::text as id from jobs where ${text}`,
    values,
    null,
  );

  let total = free.length;

  // One by one: who waits for one lock and holds none is in nobody's way.
  for (const row of held) {
    const changed = await driver.query(
      `${update} and id = $1::uuid returning turn`,
      [readColumn.text(row, "id")],
      null,
    );

    total += changed.length;
  }

  return total;
};
