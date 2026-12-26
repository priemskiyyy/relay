import { SQL } from "bun";
import { afterAll, beforeAll, test } from "bun:test";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { testDriver } from "src/testing/testDriver.fixture";
import { postgres } from "src/utils/postgres";

testDriver({
  runner: { test, beforeAll, afterAll },
  connect: async () => {
    const sql = new SQL(await createDatabase("bun"), { max: 20 });

    return {
      open: () => postgres({ sql }),
      ask: async (text) => Array.from<object>(await sql.unsafe(text)),
      write: (tx, text) => tx`insert into written (text) values (${text})`,
      send: (tx, text) => tx.unsafe(text),
      close: () => sql.close(),
    };
  },
});
