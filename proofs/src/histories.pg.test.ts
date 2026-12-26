import { Pool } from "pg";
import { FROZEN } from "src/frozenClock.fixture";
import { testHistories } from "src/testHistories.fixture";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { createHarness } from "src/testing/createHarness.fixture";
import { testMoments } from "src/testMoments.fixture";
import { pg } from "src/utils/pg";
import { afterAll } from "vitest";

const connectionString = await createDatabase("histories");
const pool = new Pool({ connectionString, max: 5 });

await pool.query(FROZEN);

afterAll(() => pool.end());

const create = () =>
  createHarness({
    open: () => pg({ pool }),
    ask: async (text) => (await pool.query<object>(text)).rows,
    write: (client, text) =>
      client.query("insert into written (text) values ($1)", [text]),
    send: (client, text) => client.query(text),
    close: () => pool.end(),
  });

testMoments("PostgreSQL", create);
testHistories("PostgreSQL", create);
