import type { Ask } from "src/types/internal/Ask";
import type { Finding } from "src/types/internal/Finding";
import type { Row } from "src/types/internal/Row";
import { readColumn } from "src/utils/internal/readColumn";

/** Those that an order fills. */
const FILLED = ["id", "task", "key", "until", "lane", "input", "run_at"];

const COLUMNS = [
  ...FILLED,
  ...["state", "attempt", "turn", "leased_until", "reason", "ended_at"],
];

const INDEXES = ["jobs_due", "jobs_time", "jobs_running"];

const HELP = {
  column: "So this is not the table of `schema`.",
  index:
    "Run `schema` of @priemskiyyy/relay-postgres again. If the index is there and not valid, drop it first.",
};

/** What stops an order, although all columns are there. A tool for migrations can do that, or somebody who added a column. A trigger may fill what an order leaves out. */
const findObstacles = async (ask: Ask) => {
  const [table = {}] = await ask(
    `select
      (select count(*) from pg_index where indrelid = to_regclass('jobs')
        and indisunique and indisvalid and indimmediate
        and not indnullsnotdistinct and indpred is null and indexprs is null
        and (
          select array_agg(attname::text order by attname) from pg_attribute
          where attrelid = indrelid
            and attnum = any((indkey::int2[])[0:indnkeyatts - 1])
        ) = array['key', 'task']
      )::int as uniques,
      (to_regclass('jobs_id_seq') is not null)::text as counts,
      (select format_type(atttypid, null) from pg_attribute
        where attrelid = to_regclass('jobs') and attname = 'id'
      ) as ids,
      (select attnotnull from pg_attribute
        where attrelid = to_regclass('jobs') and attname = 'key'
      )::text as keyed`,
    [],
  );

  const empty = await ask(
    `select attname as name from pg_attribute
    where attrelid = to_regclass('jobs') and attnum > 0 and not attisdropped
      and attnotnull and not atthasdef and attidentity = ''
      and attname not in (
        select name from json_array_elements_text($1::text::json) as asked(name)
      )
      and not exists (
        select from pg_trigger where tgrelid = attrelid and not tgisinternal
      )
    order by attnum`,
    [JSON.stringify(FILLED)],
  );

  const obstacles = empty.map(
    (row) =>
      `the column \`${readColumn.text(row, "name")}\` takes no empty value and has no default, so no order can be written. Give it one.`,
  );

  if (readColumn.number(table, "uniques") === 0) {
    obstacles.push(
      "the unique index over just `task` and `key` is missing, so no order can be written. Run: alter table jobs add unique (task, key)",
    );
  }

  if (readColumn.text(table, "counts") === "false") {
    obstacles.push(
      "the sequence `jobs_id_seq` is missing, so no order can be written. Run `schema` of @priemskiyyy/relay-postgres again.",
    );
  }

  const ids = readColumn.text(table, "ids");

  if (ids !== "uuid") {
    obstacles.push(
      `the column \`id\` is \`${ids}\` and not \`uuid\`, so no order can be written. It is \`uuid\` in \`schema\`.`,
    );
  }

  if (readColumn.text(table, "keyed") === "true") {
    obstacles.push(
      "the column `key` takes no empty value, so a job without `unique` cannot be ordered. Run: alter table jobs alter key drop not null",
    );
  }

  return obstacles;
};

/** Whether the table is the one of `schema`. Without an index everything works, and slower every day. */
export const checkTable = async (
  ask: Ask,
): Promise<{ isUsable: boolean; findings: Finding[] }> => {
  const [table = {}] = await ask(
    `select
      split_part(current_setting('server_version'), ' ', 1) as version,
      (select count(*) from pg_class where oid = to_regclass('jobs'))::int as tables`,
    [],
  );

  const version = `PostgreSQL ${readColumn.text(table, "version")}`;

  if (readColumn.number(table, "tables") === 0) {
    const text = `${version} has no table \`jobs\` here. Run \`schema\` of @priemskiyyy/relay-postgres.`;

    return { isUsable: false, findings: [{ label: "TABLE", job: null, text }] };
  }

  const columns = await ask(
    `select name from json_array_elements_text($1::text::json) as asked(name)
    where name not in (
      select attname from pg_attribute
      where attrelid = to_regclass('jobs') and attnum > 0 and not attisdropped
    )`,
    [JSON.stringify(COLUMNS)],
  );

  const indexes = await ask(
    `select name from json_array_elements_text($1::text::json) as asked(name)
    where name not in (
      select relname from pg_index join pg_class on pg_class.oid = indexrelid
      where indrelid = to_regclass('jobs') and indisvalid
    )`,
    [JSON.stringify(INDEXES)],
  );

  const toFinding =
    (kind: "column" | "index") =>
    (row: Row): Finding => {
      const name = readColumn.text(row, "name");

      return {
        label: "TABLE",
        job: null,
        text: `the ${kind} \`${name}\` is missing. ${HELP[kind]}`,
      };
    };

  const missing = [
    ...columns.map(toFinding("column")),
    ...indexes.map(toFinding("index")),
  ];

  // Nobody reads a table without its columns, so nothing else matters then.
  if (columns.length > 0) {
    return { isUsable: false, findings: missing };
  }

  for (const text of await findObstacles(ask)) {
    missing.push({ label: "TABLE", job: null, text });
  }

  if (missing.length > 0) {
    return { isUsable: true, findings: missing };
  }

  const text = `${version} has the table \`jobs\` with its ${INDEXES.length} indexes`;

  return { isUsable: true, findings: [{ label: "ok", job: null, text }] };
};
