import { job, Relay } from "@priemskiyyy/relay";
import { effect } from "@priemskiyyy/relay-effect";
import { postgres } from "@priemskiyyy/relay-postgres";
import { Context, Effect, Layer } from "effect";
import connect from "postgres";
import type { TransactionSql } from "postgres";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, expect, test } from "vitest";
import { z } from "zod";

const sql = connect(await createDatabase("effect"), { onnotice: () => {} });

const relay = new Relay({
  store: postgres({ sql }),
  jobs: { ship: job({ input: z.object({ order: z.string() }) }) },
});

class Transaction extends Context.Service<Transaction, TransactionSql>()(
  "Transaction",
) {}

const { jobs, transaction, worker } = effect(relay, { tx: Transaction });

class Parcels extends Context.Service<
  Parcels,
  { send: (parcel: { order: string; key: string }) => Effect.Effect<void> }
>()("Parcels") {}

afterAll(() => sql.end());

const createOrder = (order: string) =>
  Effect.gen(function* () {
    const tx = yield* Transaction;

    yield* Effect.promise(() => tx`insert into orders (id) values (${order})`);
    yield* jobs.ship({ order });
  });

const placeOrder = (order: string) => transaction(createOrder(order));

const removeOrder = (order: string) =>
  Transaction.use((tx) =>
    Effect.promise(() => tx`delete from orders where id = ${order}`),
  );

const work = worker({
  ship: ({ order }, { job: { id }, finish }) =>
    Effect.gen(function* () {
      const { send } = yield* Parcels;

      yield* send({ order, key: id });
      yield* finish(removeOrder(order));
    }),
});

test("an order in the transaction of the fiber, and a worker with a scope", async () => {
  const sent: string[] = [];

  const parcels = Layer.succeed(Parcels, {
    send: ({ order }) => Effect.sync(() => sent.push(order)),
  });

  await Effect.runPromise(placeOrder("o1"));

  await sql.begin((tx) =>
    createOrder("o2").pipe(
      Effect.provideService(Transaction, tx),
      Effect.runPromise,
    ),
  );

  await Effect.runPromise(
    Effect.gen(function* () {
      yield* work;
      yield* Effect.promise(() =>
        expect.poll(() => sql`select id from orders`).toEqual([]),
      );
    }).pipe(Effect.scoped, Effect.provide(parcels)),
  );

  expect(sent.toSorted()).toEqual(["o1", "o2"]);
});
