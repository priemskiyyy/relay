import { setTimeout } from "node:timers/promises";
import { job, Relay } from "@priemskiyyy/relay";
import { postgres, schema } from "@priemskiyyy/relay-postgres";
import { pg } from "@priemskiyyy/relay-postgres/pg";
import { Context, Effect } from "effect";
import { Pool } from "pg";
import type { PoolClient } from "pg";
import connect from "postgres";
import type { TransactionSql } from "postgres";
import { effect } from "src/utils/effect";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";

class Transaction extends Context.Service<Transaction, TransactionSql>()(
  "Transaction",
) {}

const { DATABASE_URL: server = "" } = process.env;
const name = "relay_test_effect";
const url = new URL(server);

url.pathname = `/${name}`;

const admin = connect(server, { max: 1, onnotice: () => {} });
const sql = connect(url.href, { max: 5, onnotice: () => {} });

beforeAll(async () => {
  await admin`drop database if exists ${admin(name)} with (force)`;
  await admin`create database ${admin(name)}`;
  await sql.unsafe(schema);
  await sql`create table letters (text text not null)`;
});

afterAll(async () => {
  await sql.end();
  await admin`drop database if exists ${admin(name)} with (force)`;
  await admin.end();
});

const write = (text: string) =>
  Transaction.use((tx) =>
    Effect.promise(() => tx`insert into letters ${tx({ text })}`),
  );

const read = async () => {
  const rows = await sql<{ text: string }[]>`select text from letters`;

  return rows.map(({ text }) => text).toSorted();
};

const inTransaction = <Value, Failure>(
  work: Effect.Effect<Value, Failure, Transaction>,
) =>
  sql.begin((tx) =>
    Effect.runPromise(Effect.provideService(work, Transaction, tx)),
  );

test("the row, the order and the end of the job each share one transaction of PostgreSQL", async () => {
  const relay = new Relay({
    store: postgres({ sql }),
    jobs: { answer: job({ input: z.object({ to: z.string() }) }) },
  });

  const { jobs, transaction, worker } = effect(relay, { tx: Transaction });

  const ask = (to: string) =>
    Effect.andThen(write(`to ${to}`), jobs.answer({ to }));

  const lost = inTransaction(
    Effect.andThen(ask("nobody"), Effect.fail(new Error("undo"))),
  );

  await expect(lost).rejects.toThrow("undo");
  await inTransaction(ask("Ada"));
  await Effect.runPromise(transaction(ask("Bob")));
  await expect(
    Effect.runPromise(
      transaction(Effect.andThen(ask("nobody"), Effect.fail("undo"))),
    ),
  ).rejects.toThrow("undo");

  const tries = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { drain } = yield* worker(
          {
            answer: ({ to }, { finish, fail }) =>
              Effect.gen(function* () {
                if (to === "Bob") {
                  // Rolled back with the rest of what it saved.
                  yield* finish(Effect.andThen(write("lost"), fail("no Bob")));
                }

                yield* finish(write(`from ${to}`));
              }),
          },
          { look: "1h" },
        );

        return yield* Effect.promise(drain);
      }),
    ),
  );

  expect(await read()).toEqual(["from Ada", "to Ada", "to Bob"]);
  expect(await relay.jobs.answer.failed()).toMatchObject([
    { reason: "no Bob" },
  ]);
  expect(tries).toBeLessThanOrEqual(2);
});

class Client extends Context.Service<Client, PoolClient>()("Client") {}

test("an interrupted order is over before its transaction is, so it is rolled back", async () => {
  const pool = new Pool({ connectionString: url.href });
  const read = Promise.withResolvers<null>();

  const input = z.object({ to: z.string() }).refine(async () => {
    await setTimeout(20);
    read.resolve(null);

    return true;
  });

  const relay = new Relay({
    store: pg({ pool }),
    jobs: { ask: job({ input }) },
  });

  const { jobs } = effect(relay, { tx: Client });
  const client = await pool.connect();

  await client.query("begin");

  const work = Effect.all([jobs.ask({ to: "Eve" }), Effect.fail("undo")], {
    concurrency: "unbounded",
  });

  await expect(
    Effect.runPromise(Effect.provideService(work, Client, client)),
  ).rejects.toThrow("undo");
  await client.query("rollback");

  // An order that is still on its way would arrive on this client now, outside of any transaction.
  await read.promise;
  await setTimeout(20);

  const { rows } = await client.query("select from jobs where task = 'ask'");

  client.release();
  await pool.end();

  expect(rows).toEqual([]);
});
