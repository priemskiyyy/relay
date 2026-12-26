import { PGlite } from "@electric-sql/pglite";
import { CLOCK } from "src/testing/clock.fixture";
import { testDriver } from "src/testing/testDriver.fixture";
import { pglite } from "src/utils/pglite";
import { schema } from "src/utils/schema";
import { afterAll, beforeAll, test } from "vitest";

testDriver({
  runner: { test, beforeAll, afterAll },
  hasOneConnection: true,
  connect: async () => {
    const db = new PGlite();

    await db.exec(CLOCK);
    await db.exec("set search_path = clock, public, pg_catalog");
    await db.exec(schema);

    return {
      open: () => pglite({ db }),
      ask: async (text) => (await db.query<object>(text)).rows,
      write: (tx, text) =>
        tx.query("insert into written (text) values ($1)", [text]),
      send: (tx, text) => tx.exec(text),
      close: () => db.close(),
    };
  },
});
