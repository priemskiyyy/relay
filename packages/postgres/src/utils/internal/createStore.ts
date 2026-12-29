import type { Driver } from "src/types/Driver";
import type { PostgresStore } from "src/types/PostgresStore";
import { addOrders } from "src/utils/internal/addOrders";
import { changeStopped } from "src/utils/internal/changeStopped";
import { endJob } from "src/utils/internal/endJob";
import { forgetJobs } from "src/utils/internal/forgetJobs";
import { freeLost } from "src/utils/internal/freeLost";
import { LaneFinder } from "src/utils/internal/LaneFinder";
import { planRun } from "src/utils/internal/planRun";
import { readColumn } from "src/utils/internal/readColumn";
import { renameJobs } from "src/utils/internal/renameJobs";
import { sql } from "src/utils/internal/sql";
import { takeDue } from "src/utils/internal/takeDue";
import { toTaken } from "src/utils/internal/toTaken";

export const createStore = <Transaction>(
  driver: Driver<Transaction>,
): PostgresStore<Transaction> => {
  const lanes = new LaneFinder(driver);

  return {
    // A driver may be a class, and its methods need their `this`.
    query: (text, values, transaction) =>
      driver.query(text, values, transaction),
    transaction: (run) => driver.transaction(run),
    now: async () => {
      const [row] = await driver.query(
        "select floor(extract(epoch from now()) * 1000)::float8 as now",
        [],
        null,
      );

      return readColumn.number(row ?? {}, "now");
    },
    add: (orders, transaction) => addOrders(driver, orders, transaction),
    cancel: async ({ tasks, key }, transaction) => {
      const rows = await driver.query(
        `delete from jobs
        where task = any(array(select json_array_elements_text($1::text::json))) and key = $2 and ${sql.stateOfOne} = 'WAITING' and turn = 0
        returning turn`,
        [JSON.stringify(tasks), key],
        transaction,
      );

      return rows.length > 0;
    },
    plan: (run) => planRun(driver, run),
    rename: (names) => renameJobs(driver, names),
    waiting: async () => {
      const rows = await driver.query(
        `select task, count(*)::int as count from jobs where state = 'WAITING' or ${sql.isLost} group by task`,
        [],
        null,
      );

      return rows.map((row) => ({
        task: readColumn.text(row, "task"),
        count: readColumn.number(row, "count"),
      }));
    },
    forget: ({ before }) => forgetJobs(driver, before),
    due: async (tasks) => {
      // The order makes PostgreSQL walk through an index. With `exists` it reads the whole table when most of it is due.
      const rows = await driver.query(
        `select name from json_array_elements_text($1::text::json) as asked(name)
        where (select true from jobs where task = name and ${sql.isOldest} order by run_at limit 1)
          or (select true from jobs where task = name and ${sql.isLost} order by lane, leased_until limit 1)`,
        [JSON.stringify(tasks)],
        null,
      );

      return rows.map((row) => readColumn.text(row, "name"));
    },
    take: async ({ most, ...asked }) => {
      const stopped = await freeLost(driver, { task: asked.task, most });
      const taken = await takeDue(driver, lanes, asked);

      return { taken, stopped };
    },
    end: (taken, ending, transaction) =>
      endJob(driver, { taken, ending }, transaction),
    replay: (which) => changeStopped(driver, { ...which, change: "replay" }),
    dismiss: (which) => changeStopped(driver, { ...which, change: "dismiss" }),
    list: async ({ task, state }) => {
      const rows = await driver.query(
        `select ${sql.taken}, reason, floor(extract(epoch from ended_at) * 1000)::float8 as ended
        from jobs where task = $1 and state = $2 order by jobs.id limit 100`,
        [task, state],
        null,
      );

      return rows.map((row) => ({
        ...toTaken(row),
        state,
        reason: readColumn.textOrNull(row, "reason"),
        ended: readColumn.numberOrNull(row, "ended"),
      }));
    },
    "~ask": (text, values) => driver.query(text, values, null),
  };
};
