# Relay

Jobs in your own PostgreSQL, for TypeScript. An order is a row in the same transaction as your rows, so it is there exactly when they are, and it is never lost.

**Not released yet.**

<!-- examples/shop/src/server.ts -->

```ts
// Both or neither: no order without its invoice, and no invoice without its order.
await sql.begin(async (tx) => {
  await tx`insert into orders (id, email) values (${id}, ${email})`;
  await jobs.billing.sendInvoice({ order: { id } }, { tx });
});
```

No queue to run beside the database, no dual write, and no job for an order that was rolled back.

## A job may run twice

A worker can die after it sent the email and before it said so. Nobody can prevent that, so the job runs again. Two things make it harmless:

- **`job.id`** is the same in every try. Give it to other services as their key, and a second try sends nothing.
- **`finish`** saves your rows and the end of the job in one transaction. Both or neither.

<!-- examples/shop/src/billing.work.ts -->

```ts
sendInvoice: async ({ order }, { job, finish, fail }) => {
  const { customer } =
    (await db.order(order.id)) ?? fail("the order is gone");

  await mail.send({
    to: customer.email,
    subject: "Your invoice",
    key: job.id,
  });
  await finish((tx) => db.markSent(tx, order.id));
},
```

## Whether you did it right, a test says

`attack` runs your real work with fake services, again and again. Each time something else goes wrong: a service fails, its answer is lost, the worker dies.

<!-- examples/shop/src/work.test.ts -->

```ts
await app.attack({
  act: ({ jobs }) => jobs.billing.sendInvoice({ order }, none),
  check: ({ world: { sent, invoiced } }) => {
    expect(sent.size).toBe(1);
    expect(invoiced).toEqual(["o1"]);
  },
});
```

Without the key, it answers with the shortest story that ends badly:

```text
emails: expected 2 to be 1

  1. db.order
  2. mail.send, but its answer is lost
  3. "waiting" is saved
  4. db.order
  5. mail.send
  6. finish
  7. "done" is saved
```

## Docs

1. [Getting started](docs/getting-started.md): the table, a job, an order, a worker.
2. [Jobs](docs/jobs.md): keys, lanes, retries, schedules, and how to order.
3. [Work](docs/work.md): what a handler can say, and how workers run.
4. [Testing](docs/testing.md): `simulate` and `attack`.
5. [Looking after it](docs/care.md): what failed, new names, old rows, deploys.
6. [PostgreSQL](docs/postgres.md): your client, and what a million jobs cost.
7. [Another client](docs/another-client.md): two functions, and the laws that check them.
8. [Webhooks](docs/webhooks.md) with Dock: each done once, in any order, and found when they never came. [The senders](docs/webhook-senders.md), and [how to test it](docs/webhook-testing.md).
9. [The commands](docs/commands.md): what is wrong, why a job does not run, how to take the failed ones again, and how to try a webhook on this machine.

[A small shop](examples/shop) uses all of it: its jobs, its webhooks, its work, its server and its tests. [Another app](examples/webhooks) uses all of Dock.

## Packages

| Package                                            | What it is                                                                                                                                                      |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@priemskiyyy/relay`](packages/core)              | `job`, `every` and `Relay`. No runtime dependencies. `/testing` has `simulate`, the memory store and `testRelayStore`                                           |
| [`@priemskiyyy/relay-postgres`](packages/postgres) | The store in PostgreSQL, for seven clients                                                                                                                      |
| [`@priemskiyyy/relay-effect`](packages/effect)     | The same jobs for Effect: an order joins the transaction of the fiber                                                                                           |
| [`@priemskiyyy/dock`](packages/dock)               | Webhooks among your jobs, from eleven senders and from any other. No runtime dependencies. `/testing` has `anyOrder`, `storm`, `createWebhook` and `testSender` |
| [`@priemskiyyy/relay-cli`](packages/cli)           | The command `relay`: `doctor`, `why`, `replay`, `dismiss`, and `hooks` for webhooks                                                                             |

## License

MIT
