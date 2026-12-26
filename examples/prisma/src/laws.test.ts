import { testRelayStore } from "@priemskiyyy/relay/testing";
import { prisma } from "@priemskiyyy/relay-postgres/prisma";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "src/generated/prisma/client";
import { clock } from "src/testing/clock.fixture";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, beforeAll, test } from "vitest";

const settings = {
  connectionString: await createDatabase("laws", {
    path: "clock, public, pg_catalog",
  }),
  max: 20,
};

const pool = new Pool(settings);
const db = new PrismaClient({ adapter: new PrismaPg(settings) });

beforeAll(async () => {
  await pool.query(clock);
});

afterAll(async () => {
  await db.$disconnect();
  await pool.end();
});

testRelayStore({
  test,
  create: async () => {
    await pool.query("truncate jobs, written restart identity");
    await pool.query("update passed set time = '0'");

    return {
      store: prisma({ db }),
      pass: async (time) => {
        await pool.query("update passed set time = time + $1::interval", [
          time,
        ]);
      },
      write: async (tx, text) => {
        await tx.$executeRaw`insert into written (text) values (${text})`;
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
