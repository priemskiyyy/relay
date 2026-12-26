import { testRelayStore } from "@priemskiyyy/relay/testing";
import { postgres } from "@priemskiyyy/relay-postgres";
import type { Driver } from "@priemskiyyy/relay-postgres";
import { Pool } from "pg";
import type { PoolClient } from "pg";
import { clock } from "src/testing/clock.fixture";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, beforeAll, test } from "vitest";

const pool = new Pool({
  connectionString: await createDatabase("driver", {
    path: "clock, public, pg_catalog",
  }),
});

beforeAll(async () => {
  await pool.query(clock);
});

afterAll(() => pool.end());

const driver: Driver<PoolClient> = {
  query: async (text, values, tx) => {
    const { rows } = await (tx ?? pool).query<{ [column: string]: unknown }>(
      text,
      values,
    );

    return rows;
  },
  transaction: async (run) => {
    const client = await pool.connect();

    try {
      await client.query("begin");

      const answer = await run(client);
      const { command } = await client.query("commit");

      // After an error that somebody caught, PostgreSQL takes everything back, and does not complain.
      if (command === "ROLLBACK") {
        throw new Error("Nothing was saved.");
      }

      client.release();

      return answer;
    } catch (error) {
      // Closes the connection. In the pool, a `finish` that took too long could still write on it.
      client.release(true);

      throw error;
    }
  },
};

testRelayStore({
  test,
  create: async () => {
    await pool.query("truncate jobs, written restart identity");
    await pool.query("update passed set time = '0'");

    return {
      store: postgres({ driver }),
      pass: async (time) => {
        await pool.query("update passed set time = time + $1::interval", [
          time,
        ]);
      },
      write: async (tx, text) => {
        await tx.query("insert into written (text) values ($1)", [text]);
      },
      written: async () => {
        const { rows } = await pool.query<{ text: string }>(
          "select text from written order by id",
        );

        return rows.map(({ text }) => text);
      },
    };
  },
});
