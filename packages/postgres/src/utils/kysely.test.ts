import { PGlite } from "@electric-sql/pglite";
import {
  CamelCasePlugin,
  CompiledQuery,
  Kysely,
  ParseJSONResultsPlugin,
  PGliteDialect,
  PostgresDialect,
} from "kysely";
import type { Dialect, Generated, Transaction } from "kysely";
import { Pool } from "pg";
import { CLOCK } from "src/testing/clock.fixture";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { testDriver } from "src/testing/testDriver.fixture";
import { kysely } from "src/utils/kysely";
import { schema } from "src/utils/schema";
import { afterAll, beforeAll, describe, test } from "vitest";

type Database = { written: { id: Generated<number>; text: string } };

const runner = { test, beforeAll, afterAll };

const openClient = (dialect: Dialect) => {
  const db = new Kysely<Database>({
    dialect,
    // An app may have them, and they are not for the questions of Relay.
    plugins: [new ParseJSONResultsPlugin(), new CamelCasePlugin()],
  });

  return {
    open: () => kysely({ db }),
    ask: async (text: string) =>
      (await db.executeQuery<object>(CompiledQuery.raw(text))).rows,
    write: (tx: Transaction<Database>, text: string) =>
      tx.insertInto("written").values({ text }).execute(),
    send: (tx: Transaction<Database>, text: string) =>
      tx.executeQuery(CompiledQuery.raw(text)),
    close: () => db.destroy(),
  };
};

describe("over pg", () => {
  testDriver({
    runner,
    connect: async () => {
      const connectionString = await createDatabase("kysely");
      const pool = new Pool({ connectionString, max: 20 });

      // An app has to do this itself, and the docs say so.
      pool.on("connect", (one) => one.on("error", () => {}));

      return openClient(new PostgresDialect({ pool }));
    },
  });
});

describe("over PGlite", () => {
  testDriver({
    runner,
    hasOneConnection: true,
    connect: async () => {
      const db = new PGlite();

      await db.exec(CLOCK);
      await db.exec("set search_path = clock, public, pg_catalog");
      await db.exec(schema);

      return openClient(new PGliteDialect({ pglite: db }));
    },
  });
});
