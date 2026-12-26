# @priemskiyyy/dock

Webhooks among the jobs of [Relay](https://github.com/priemskiyyy/relay). Each one is checked, stored, answered, and then done by a worker. It is right when they come twice, late, in the wrong order, or never.

No runtime dependencies, ESM only, and only what every runtime has: `Request`, `Response` and Web Crypto.

**Not released yet.**

<!-- examples/webhooks/src/invoices.test.ts -->

```ts
const webhooks = dock({
  stripe: stripe({
    secrets: [readSecret("STRIPE_WEBHOOK_SECRET")],
    events: {
      "invoice.paid": z.object({ customer: z.string(), total: z.number() }),
    },
  }),
});
```

<!-- examples/webhooks/src/invoices.test.ts -->

```ts
stripe: {
  "invoice.paid": async ({ customer }, { event }) => {
    await send(customer, { key: event.id });
  },
```

- **`events`**: each is done once, and the handler has a type. A name that Stripe does not have does not compile.
- **`follow`**: an event says only whom it is about, and you ask how it is now. So the order no longer matters.
- **What never came** is found the next day and done, and you hear of it.

The address is one line, in Hono, Next.js, Bun, Deno or a Worker: give the request to `jobs.webhooks.stripe(request)`, and its answer back.

## Senders

`/stripe`, `/github`, `/shopify`, `/linear`, `/revenuecat`, `/slack`, `/telegram`, `/whatsapp`, `/paddle`, `/twilio`, and `/standard` for everybody who follows Standard Webhooks, such as Svix, Clerk and Resend. [One that is not here](https://github.com/priemskiyyy/relay/blob/main/docs/webhook-senders.md) takes about 20 lines, and `testSender` checks them.

## Tests

`receive` sends a signed webhook through the real door, and `anyOrder` tells your work every order of them, one twice and one never:

<!-- examples/webhooks/src/work.test.ts -->

```ts
const { stories } = await anyOrder(start, {
  events,
  check: ({ world: { plans } }) => {
    expect(plans.get("cus_ada")).toBe("free");
  },
});
```

## Docs

1. [Webhooks](https://github.com/priemskiyyy/relay/blob/main/docs/webhooks.md): what to take, the address, the work, and what to do when something is wrong.
2. [The senders](https://github.com/priemskiyyy/relay/blob/main/docs/webhook-senders.md), and how to write one.
3. [Testing](https://github.com/priemskiyyy/relay/blob/main/docs/webhook-testing.md): any order, storms, and what never came.

[An app](https://github.com/priemskiyyy/relay/blob/main/examples/webhooks/README.md) uses all of it. Every mistake that does not compile, with the message you get: [contracts.messages.txt](https://github.com/priemskiyyy/relay/blob/main/packages/dock/contracts.messages.txt).

An agent finds what it needs in `skills/`, which comes with the package.

## License

MIT
