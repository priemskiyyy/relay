import { PGlite } from "@electric-sql/pglite";
import { drizzle as openDrizzle } from "drizzle-orm/pglite";
import { Kysely, PostgresDialect } from "kysely";
import type { Transaction } from "kysely";
import { Pool } from "pg";
import postgresjs from "postgres";
import type { PostgresStore } from "src/types/PostgresStore";
import { drizzle } from "src/utils/drizzle";
import { kysely } from "src/utils/kysely";
import { pglite } from "src/utils/pglite";
import { postgres } from "src/utils/postgres";
import { prisma } from "src/utils/prisma";
import { expect, test } from "vitest";

const lite = new PGlite();

// Whatever the type says, this is one of a store that nobody here knows.
function createOther<Client>(): Client;

function createOther(): unknown {
  return { query: {} };
}

const askWith = <Transaction>(store: PostgresStore<Transaction>) =>
  store.query("select 1", [], createOther<Transaction>());

const stores = {
  "postgres.js": () => askWith(postgres({ sql: postgresjs() })),
  PGlite: () => askWith(pglite({ db: lite })),
  Drizzle: () => askWith(drizzle({ db: openDrizzle({ client: lite }) })),
  Kysely: () =>
    askWith<Transaction<object>>(
      kysely({
        db: new Kysely<object>({
          dialect: new PostgresDialect({ pool: new Pool() }),
        }),
      }),
    ),
  Prisma: () =>
    askWith(prisma({ db: createOther<Parameters<typeof prisma>[0]["db"]>() })),
};

test.for(Object.entries(stores))(
  "a transaction of another client is told in words, with %s",
  async ([, ask]) => {
    await expect(ask()).rejects.toThrow("one of another client");
  },
);
