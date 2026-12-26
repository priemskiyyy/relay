import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle as overPg } from "drizzle-orm/node-postgres";
import { pgTable, serial, text as textColumn } from "drizzle-orm/pg-core";
import { drizzle as overPglite } from "drizzle-orm/pglite";
import { drizzle as overPostgres } from "drizzle-orm/postgres-js";
import { Pool } from "pg";
import postgresjs from "postgres";
import { CLOCK } from "src/testing/clock.fixture";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { testDriver } from "src/testing/testDriver.fixture";
import { drizzle } from "src/utils/drizzle";
import { schema } from "src/utils/schema";
import { afterAll, beforeAll, describe, test } from "vitest";

const runner = { test, beforeAll, afterAll };

const written = pgTable("written", {
  id: serial().primaryKey(),
  text: textColumn().notNull(),
});

describe("over pg", () => {
  testDriver({
    runner,
    connect: async () => {
      const connectionString = await createDatabase("drizzle");
      const client = new Pool({ connectionString, max: 20 });
      const db = overPg({ client });

      // An app has to do this itself, and the docs say so.
      client.on("connect", (one) => one.on("error", () => {}));

      return {
        open: () => drizzle({ db }),
        ask: async (text) => (await db.execute(sql.raw(text))).rows,
        write: (tx, text) => tx.insert(written).values({ text }),
        send: (tx, text) => tx.execute(sql.raw(text)),
        close: () => client.end(),
      };
    },
  });
});

describe("over postgres.js", () => {
  testDriver({
    runner,
    connect: async () => {
      const url = await createDatabase("drizzle_postgres");
      const client = postgresjs(url, { max: 20 });
      const db = overPostgres({ client });

      return {
        open: () => drizzle({ db }),
        ask: async (text) => Array.from(await db.execute(sql.raw(text))),
        write: (tx, text) => tx.insert(written).values({ text }),
        send: (tx, text) => tx.execute(sql.raw(text)),
        close: () => client.end(),
      };
    },
  });
});

describe("over PGlite", () => {
  testDriver({
    runner,
    hasOneConnection: true,
    connect: async () => {
      const client = new PGlite();

      await client.exec(CLOCK);
      await client.exec("set search_path = clock, public, pg_catalog");
      await client.exec(schema);

      const db = overPglite({ client });

      return {
        open: () => drizzle({ db }),
        ask: async (text) =>
          (await db.execute<{ [column: string]: unknown }>(sql.raw(text))).rows,
        write: (tx, text) => tx.insert(written).values({ text }),
        send: (tx, text) => tx.execute(sql.raw(text)),
        close: () => client.close(),
      };
    },
  });
});
