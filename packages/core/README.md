# @priemskiyyy/relay

Jobs in your own PostgreSQL: ordered in the same transaction as your rows, and never lost.

No runtime dependencies, ESM only, no side effects on import. Node 22.18 or newer.

**Not released yet.**

## What is in it

- `job` says what work there is, `every` says what is done without an order, and `Relay` puts it together with a store.
- `@priemskiyyy/relay/testing` has `simulate`, which runs your real work in a world of fakes. It also has `memory`, a store for tests whose time you move, and `testRelayStore`, the laws that every store keeps.

## A job may run twice

A worker can die after it sent the email and before it said so. So give `job.id` to other services as their key, and save your rows with `finish`, in one transaction with the end of the job.

<!-- examples/shop/src/billing.work.ts -->

```ts
await mail.send({
  to: customer.email,
  subject: "Your invoice",
  key: job.id,
});
await finish((tx) => db.markSent(tx, order.id));
```

`attack` says whether you did. It runs the work again and again, each time with other trouble, and answers with the shortest story that ends badly.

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

[Getting started](https://github.com/priemskiyyy/relay/blob/main/docs/getting-started.md) has the rest.

Every mistake that does not compile, with the message you get: [contracts.messages.txt](https://github.com/priemskiyyy/relay/blob/main/packages/core/contracts.messages.txt).

## License

MIT
