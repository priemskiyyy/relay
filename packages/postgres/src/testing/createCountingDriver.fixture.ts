import type { Pool, PoolClient } from "pg";
import type { Driver } from "src/types/Driver";
import { z } from "zod";

type Plan = {
  "Actual Rows": number;
  "Actual Loops": number;
  "Rows Removed by Filter": number;
  "Rows Removed by Join Filter": number;
  Plans: Plan[];
};

const plan: z.ZodType<Plan> = z.lazy(() =>
  z.object({
    "Actual Rows": z.number(),
    "Actual Loops": z.number(),
    "Rows Removed by Filter": z.number().default(0),
    "Rows Removed by Join Filter": z.number().default(0),
    Plans: z.array(plan).default([]),
  }),
);

const answer = z.tuple([
  z.object({ "QUERY PLAN": z.tuple([z.object({ Plan: plan })]) }),
]);

const countRows = (node: Plan): number => {
  const rows =
    node["Actual Rows"] +
    node["Rows Removed by Filter"] +
    node["Rows Removed by Join Filter"];

  return node.Plans.reduce(
    (total, inner) => total + countRows(inner),
    node["Actual Loops"] * rows,
  );
};

/** Counts the rows that each question looks at, in every step of its plan. Unlike the time, this is the same on each machine. So each question is asked twice, and the first time is taken back. */
export const createCountingDriver = (pool: Pool) => {
  const counted = { rows: 0 };

  const driver: Driver<PoolClient> = {
    query: async (text, values, client) => {
      if (client === null) {
        return driver.transaction((own) => driver.query(text, values, own));
      }

      await client.query("savepoint counted");

      const { rows: explained } = await client.query(
        `explain (analyze, format json) ${text}`,
        values,
      );

      await client.query("rollback to counted");

      const [{ "QUERY PLAN": plans }] = answer.parse(explained);

      counted.rows += countRows(plans[0].Plan);

      const { rows } = await client.query<{ [column: string]: unknown }>(
        text,
        values,
      );

      return rows;
    },
    transaction: async (run) => {
      const client = await pool.connect();

      try {
        await client.query("begin");

        const value = await run(client);

        await client.query("commit");
        client.release();

        return value;
      } catch (error) {
        client.release(true);

        throw error;
      }
    },
  };

  return { driver, counted };
};
