import { SQL } from "bun";
import { afterAll, beforeAll, test } from "bun:test";
import { sql } from "drizzle-orm";
import { drizzle as openDrizzle } from "drizzle-orm/bun-sql";
import { pgTable, serial, text as textColumn } from "drizzle-orm/pg-core";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { testDriver } from "src/testing/testDriver.fixture";
import { drizzle } from "src/utils/drizzle";

const written = pgTable("written", {
  id: serial().primaryKey(),
  text: textColumn().notNull(),
});

testDriver({
  runner: { test, beforeAll, afterAll },
  connect: async () => {
    const client = new SQL(await createDatabase("drizzle_bun"), { max: 20 });
    const db = openDrizzle({ client });

    return {
      open: () => drizzle({ db }),
      ask: async (text) => Array.from<object>(await db.execute(sql.raw(text))),
      write: (tx, text) => tx.insert(written).values({ text }),
      send: (tx, text) => tx.execute(sql.raw(text)),
      close: () => client.close(),
    };
  },
});
