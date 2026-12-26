# @priemskiyyy/relay-effect

[Relay](https://github.com/priemskiyyy/relay) for [Effect](https://effect.website) 4. An order joins the transaction of the fiber, and a worker needs exactly the services that its handlers need.

No runtime dependencies besides Effect, ESM only.

**Not released yet.**

## The same jobs, as effects

`tx` is the service in which your transaction is found:

<!-- examples/guide/src/effect.test.ts -->

```ts
class Transaction extends Context.Service<Transaction, TransactionSql>()(
  "Transaction",
) {}

const { jobs, transaction, worker } = effect(relay, { tx: Transaction });
```

An order needs that service. Without a transaction around it, it does not compile, unless it says `{ tx: "none" }`.

<!-- examples/guide/src/effect.test.ts -->

```ts
const createOrder = (order: string) =>
  Effect.gen(function* () {
    const tx = yield* Transaction;

    yield* Effect.promise(() => tx`insert into orders (id) values (${order})`);
    yield* jobs.ship({ order });
  });
```

`transaction` opens one and provides it. What the effect fails with keeps its type:

<!-- examples/guide/src/effect.test.ts -->

```ts
const placeOrder = (order: string) => transaction(createOrder(order));
```

Nothing is saved when the effect fails or is interrupted. Only an interruption in the middle of the commit comes too late: the fiber waits for the commit, and is interrupted although your rows are there. A commit that fails is a defect, and so is a database that does not answer.

A `transaction` inside of another is one of its own. It is saved on its own and needs a second connection, so with a full pool both may wait for ever, if nobody gives them a timeout. What you fork inside of a transaction has to be over before it is.

One that you open yourself is as good. Provide it, and wait for the effect before it ends:

<!-- examples/guide/src/effect.test.ts -->

```ts
await sql.begin((tx) =>
  createOrder("o2").pipe(
    Effect.provideService(Transaction, tx),
    Effect.runPromise,
  ),
);
```

A worker works until its scope closes, and then waits for what is under way. The services of its handlers are in its type, so nothing starts without `Parcels`.

<!-- examples/guide/src/effect.test.ts -->

```ts
const work = worker({
  ship: ({ order }, { job: { id }, finish }) =>
    Effect.gen(function* () {
      const { send } = yield* Parcels;

      yield* send({ order, key: id });
      yield* finish(removeOrder(order));
    }),
});
```

## A handler

- To succeed means done. To fail means try again, and the `_tag` of the error is the reason that is kept, with its message: `MailDown: no answer`.
- `finish(save)` runs `save` in a transaction that also ends the job. `save` finds it in the same service as an order does, and its errors keep their types.
- `later("10m")` and `fail("why")` are effects that end the try.
- Each try has a scope of its own. When it takes longer than the `timeout` of the job, its fiber is interrupted.

A job may run twice, here as everywhere: give `job.id` to other services as their key, and save your rows in `finish`.

Two workers in one scope stop one after the other, as everything does in a scope. Give each its own scope, and close them at once, when that takes too long for you.

Work that stands in a file of its own says what it needs with `EffectHandlers<typeof tree, Transaction, Mail>`.

Every mistake that does not compile, with the message you get: [contracts.messages.txt](https://github.com/priemskiyyy/relay/blob/main/packages/effect/contracts.messages.txt).

## License

MIT
