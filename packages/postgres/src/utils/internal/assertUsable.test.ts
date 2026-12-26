import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle as openDrizzle } from "drizzle-orm/node-postgres";
import { CompiledQuery, Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { drizzle } from "src/utils/drizzle";
import { kysely } from "src/utils/kysely";
import { pglite } from "src/utils/pglite";
import { afterAll, beforeAll, expect, test } from "vitest";

const pool = new Pool({ connectionString: await createDatabase("usable") });
const overDrizzle = drizzle({ db: openDrizzle({ client: pool }) });

const overKysely = kysely({
  db: new Kysely<object>({ dialect: new PostgresDialect({ pool }) }),
});

const lite = new PGlite();

pool.on("connect", (client) => client.on("error", () => {}));

beforeAll(() => lite.waitReady);

afterAll(() => Promise.all([pool.end(), lite.close()]));

/** A transaction in which this question fails, and somebody catches its error. */
const clients = {
  drizzle: (text: string) =>
    overDrizzle.transaction(async (tx) => {
      await expect(tx.execute(sql.raw(text))).rejects.toThrow();
    }),
  kysely: (text: string) =>
    overKysely.transaction(async (tx) => {
      await expect(tx.executeQuery(CompiledQuery.raw(text))).rejects.toThrow();
    }),
};

test.for(Object.entries(clients))(
  "%s says that somebody caught an error, and only when that is so",
  async ([, save]) => {
    const reason = "somebody caught its error";

    await expect(save("select 1 / 0")).rejects.toThrow(reason);
    await expect(
      save("select pg_terminate_backend(pg_backend_pid())"),
    ).rejects.not.toThrow(reason);
  },
);

test("an older PGlite does not say that everything was taken back, and the store does", async () => {
  const store = pglite<PGlite>({
    db: {
      query: (text, values) => lite.query<object>(text, values),
      transaction: async (run) => {
        await lite.query("begin");
        await run(lite);
        await lite.query("commit");
      },
    },
  });

  const saved = store.transaction(async (tx) => {
    await expect(tx.query("select 1 / 0")).rejects.toThrow();
  });

  await expect(saved).rejects.toThrow("somebody caught its error");
});
