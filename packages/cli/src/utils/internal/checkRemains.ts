import type { Ask } from "src/types/internal/Ask";
import type { Finding } from "src/types/internal/Finding";
import { readColumn } from "src/utils/internal/readColumn";
import { toCount } from "src/utils/internal/toCount";
import { toLine } from "src/utils/internal/toLine";
import { toWords } from "src/utils/internal/toWords";

/** With so many a take needs some 40 milliseconds more. */
const MANY = 100_000;

/** A large table has more of them, and nothing is wrong. With `schema` PostgreSQL begins to clear it at 2 percent, and needs a while. */
const SHARE = 0.1;

/** Who has a transaction open for the longest time. PostgreSQL shows only those of the same role, unless it is told otherwise. */
const describeOldest = async (ask: Ask) => {
  const [row] = await ask(
    `select pid, application_name as program,
      (extract(epoch from clock_timestamp() - xact_start) * 1000)::float8 as age
    from pg_stat_activity
    where datname = current_database() and pid <> pg_backend_pid()
      and (backend_xid is not null or backend_xmin is not null)
    order by xact_start limit 1`,
    [],
  );

  if (row === undefined) {
    return "None is seen here, so if they stay, look for a replication slot that nobody reads, or for autovacuum that is off";
  }

  const age = toWords(readColumn.number(row, "age"));
  const program = toLine(readColumn.text(row, "program"));
  const pid = `pid ${readColumn.number(row, "pid")}`;

  return `The oldest one is open for ${age}: ${program === "" ? pid : `${program}, ${pid}`}`;
};

/** Each job leaves rows behind that nobody sees any more. PostgreSQL has to keep them while a transaction is open that began earlier, and every look for work reads past them. So a forgotten one makes all jobs slower, a little more with each that is done. */
export const checkRemains = async (ask: Ask): Promise<Finding[]> => {
  const [table = {}] = await ask(
    `select coalesce(sum(n_dead_tup), 0)::float8 as remains, coalesce(sum(n_live_tup), 0)::float8 as rows
    from pg_stat_user_tables where relid = to_regclass('jobs')`,
    [],
  );

  const remains = readColumn.number(table, "remains");

  if (remains <= Math.max(MANY, readColumn.number(table, "rows") * SHARE)) {
    return [];
  }

  return [
    {
      label: "note",
      job: null,
      text: `${toCount(remains)} rows of before are still in the table, and each look for work reads past them. PostgreSQL clears them away when no transaction needs them any more. ${await describeOldest(ask)}`,
    },
  ];
};
