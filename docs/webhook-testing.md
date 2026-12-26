# Testing webhooks

[`simulate`](testing.md) brings their side, too. `receive` writes the event as they would, signs it, and sends it through the real door. The type and the data are checked by the compiler.

<!-- examples/webhooks/src/work.test.ts -->

```ts
test("one letter for each invoice, however often Stripe tells", async () => {
  const { receive, run, world: seen } = start();

  await receive.webhooks.stripe("invoice.paid", invoice, { times: 3 });
  await run();

  expect([...seen.sent.values()]).toEqual(["Thank you for 20 €"]);
});
```

The time of a simulation [begins with 2026](testing.md#time), and `Date` is not a part of it.

What is refused needs a request of your own, because `receive` always signs:

<!-- examples/webhooks/src/work.test.ts -->

```ts
const answer = await jobs.webhooks.stripe(
  new Request("http://localhost/webhooks/stripe", {
    method: "POST",
    body: JSON.stringify({ id: "evt_1", type: "invoice.paid" }),
  }),
);

expect(answer.status).toBe(401);
```

## Any order

`anyOrder` tells your work every order of up to six events: worked on one by one, all at once, one of them twice, and one of them never. The end has to be the same each time. A copy has the id of the first one, as it would from a real sender. For two events with the same data, write two.

<!-- examples/webhooks/src/work.test.ts -->

```ts
const events = {
  created: ({ receive }: App) =>
    receive.webhooks.stripe("customer.subscription.created", about),
  failed: ({ receive }: App) =>
    receive.webhooks.stripe("invoice.payment_failed", about),
  canceled: ({ receive }: App) =>
    receive.webhooks.stripe("customer.subscription.deleted", about),
};
```

<!-- examples/webhooks/src/work.test.ts -->

```ts
const { stories } = await anyOrder(start, {
  events,
  check: ({ world: { plans } }) => {
    expect(plans.get("cus_ada")).toBe("free");
  },
});
```

The usual code, which saves what the event says, fails like this:

```text
Our copy says "active", and the shop says "canceled".

They came like this:
  1. created
  2. canceled
  3. paid
```

A lost event has two days to be made good. `lost: "7d"` gives it more, and `lost: "never"` leaves these stories out, for events that nobody can ask for later.

With [`tx: "real"`](testing.md#with-your-own-sql) your SQL is told all of this in a real database. `before` comes first in every story, so it empties the tables:

<!-- examples/webhooks/src/database.test.ts -->

```ts
const before = async () => {
  await sql`truncate customers`;
  await sql`insert into customers (id, plan) values ('cus_ada', 'pro')`;
};
```

<!-- examples/webhooks/src/database.test.ts -->

```ts
await anyOrder(start, { before, events, check });
```

## A storm

`storm` is for more events, and for longer stories: some are lost, some come three times, and between them workers work or hours go by. The same `seed` tells the same stories. When one ends badly, `storm` tells it again with fewer and fewer steps, and shows you only those that matter.

<!-- examples/webhooks/src/work.test.ts -->

```ts
await storm(start, {
  events: {
    ...events,
    paid: ({ receive }) => receive.webhooks.stripe("invoice.paid", invoice),
  },
  check: ({ world: { plans } }) => {
    expect(plans.get("cus_ada")).toBe("free");
  },
  stories: 200,
});
```

## Everything else that can go wrong

[`attack`](testing.md#attack) works here as with any job: a service fails, its answer is lost, the worker dies.

<!-- examples/webhooks/src/work.test.ts -->

```ts
await start().attack({
  act: ({ receive }) => receive.webhooks.stripe("invoice.paid", invoice),
  check: ({ world: { sent, plans } }) => {
    expect(sent.size).toBe(1);
    expect(plans.get("cus_ada")).toBe("free");
  },
  troubles: 1,
});
```

And one that never came. The first daily look comes within a day, and only then a search begins: what happened before it may have been done by somebody else. That is why this one is lost on the second day.

<!-- examples/webhooks/src/work.test.ts -->

```ts
await advance("25h");

seen.listed.push({
  id: "evt_lost",
  type: "invoice.paid",
  created: Date.UTC(2026, 0, 2, 6) / 1_000,
  data: { object: invoice },
});

await advance("2d");

expect([...seen.sent.keys()]).toEqual(["evt_lost"]);
```

## Your real server

`createWebhook` gives you what a sender would send, as a `Request`. It has everything that `receive` would write, and goes to your server like any other: here through [Hono](https://hono.dev), Dock and PostgreSQL to a worker.

<!-- examples/webhooks/src/server.test.ts -->

```ts
const request = await createWebhook(stripe({ secrets: ["only-for-tests"] }), {
  type: "invoice.paid",
  data: { customer: "cus_1", total: 500 },
  url: "http://localhost/webhooks/stripe",
});
```

A request can be sent once, so `request.clone()` is how the same event comes twice:

<!-- examples/webhooks/src/server.test.ts -->

```ts
expect(await send(request.clone())).toBe('{"answer":"queued"}');
expect(await send(request)).toBe('{"answer":"duplicate"}');
```

The types know nothing about your events here, because your server may be sent what it does not want. `id`, `at` and `envelope` are yours to say, too.

## On a server that runs

[`relay hooks send` and `relay hooks storm`](commands.md) sign events and send them to your server on this machine: one, or thousands, with copies and forged ones between them.
