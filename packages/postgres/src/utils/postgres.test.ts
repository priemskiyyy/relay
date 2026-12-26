import postgresjs from "postgres";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { testDriver } from "src/testing/testDriver.fixture";
import { postgres } from "src/utils/postgres";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const runner = { test, beforeAll, afterAll };

describe("as it comes", () => {
  testDriver({
    runner,
    connect: async () => {
      const sql = postgresjs(await createDatabase("postgresjs"), { max: 20 });

      return {
        open: () => postgres({ sql }),
        ask: async (text) => Array.from<object>(await sql.unsafe(text)),
        write: (tx, text) => tx`insert into written (text) values (${text})`,
        send: (tx, text) => tx.unsafe(text),
        close: () => sql.end(),
      };
    },
  });
});

describe("with the options of an app", () => {
  testDriver({
    runner,
    connect: async () => {
      const sql = postgresjs(await createDatabase("postgresjs_options"), {
        max: 20,
        prepare: false,
        transform: postgresjs.camel,
        types: { bigint: postgresjs.BigInt },
      });

      return {
        open: () => postgres({ sql }),
        ask: async (text) => Array.from<object>(await sql.unsafe(text)),
        write: (tx, text) => tx`insert into written (text) values (${text})`,
        send: (tx, text) => tx.unsafe(text),
        close: () => sql.end(),
      };
    },
  });
});

test("a transaction that is rolled back by hand is not saved, and says so", async () => {
  const sql = postgresjs(await createDatabase("postgresjs_rollback"));

  const saved = postgres({ sql }).transaction(async (tx) => {
    await tx`insert into written (text) values ('lost')`;
    await tx.rollback();
  });

  await expect(saved).rejects.toThrow("Nothing was saved");
  expect(await sql`select text from written`.values()).toEqual([]);
  await sql.end();
});

test("a part of a transaction can be rolled back by hand", async () => {
  const sql = postgresjs(await createDatabase("postgresjs_part"));

  await postgres({ sql }).transaction(async (tx) => {
    await tx`insert into written (text) values ('kept')`;
    await tx.savepoint(async (inner) => {
      await inner`insert into written (text) values ('lost')`;
      await inner.rollback();
    });
  });

  expect(await sql`select text from written`.values()).toEqual([["kept"]]);
  await sql.end();
});
