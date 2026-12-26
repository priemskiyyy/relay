---
name: take-webhooks
description: "Use when an app takes webhooks with @priemskiyyy/dock: choosing between `events` and `follow`, writing the schemas, the address in a server, the handlers `look`, `everyone` and `missed`, the options of `dock`, changing a secret, or finding out why a signature is wrong, an event was refused, or a job is in `failed`. Not for a sender that Dock does not have (write-sender), and not for tests (test-webhooks)."
metadata:
  library: "@priemskiyyy/dock"
sources:
  - src/utils/dock.ts
  - src/utils/follow.ts
  - src/types/DockOptions.ts
  - src/types/Note.ts
  - priemskiyyy/relay:docs/webhooks.md
  - priemskiyyy/relay:docs/webhook-senders.md
---

# Taking webhooks

Dock is a part of Relay: `new Relay({ store, jobs: { webhooks: dock({ ... }) } })`. It has no store, no queue and no server of its own.

## Rules

- Ask of each event: **can I ask for it later?** Yes, a customer or a subscription: `follow`. No, a payment or a message: `events`. One event may be in both.
- In `follow`, the schema reads only the id. The handler `look` asks the sender's API how it is now. Never save what the event said.
- In `events`, take only the fields that you use. Never a schema of the whole object, and never a closed list of words: a new word would stop the job.
- Give Dock the raw `Request`. Nothing may read the body before it.
- Give `event.id` to other services as their key. A handler may run twice, like every job.
- A handler that fails is tried again 12 times in about 40 minutes, and then kept as failed. The worker writes that to `console.error`. When the app has an alarm, give the worker an `onError` and look for `during === "job"`.
- Save with `finish((tx) => ...)`, so that your rows and the end of the job are one transaction.
- When the webhook is about something that your app has just made, such as a mail or a payment, its id may not be saved yet. Answer with `later("10s")`, and with `fail` when the event is older than an hour.
- GitHub never tries again by itself. Copy [`redeliver.ts`](https://github.com/priemskiyyy/relay/blob/main/examples/webhooks/src/redeliver.ts), which asks it every hour.
- With Stripe Connect, `missed` asks each connected account with `{ stripeAccount: account }` and gives `{ ...event, account }`. The list of the platform has only its own events. One that has disconnected answers with the code `account_invalid`: skip it, or the others are never asked.
- Give a list of Stripe back without `await`. Awaited, it is only the first page.
- Never write a secret into the code, a test or a message. Read it from the environment, and let the app fail at the start when it is missing.
- Whose event it is may stand around it: `account` with Stripe Connect, `team_id` at Slack, the header `x-shopify-shop-domain`. Ask with `envelope: z.object({ account: z.string() })` beside `events`, and read `event.envelope`. A `follow` takes an `envelope` of its own, and `id` gets it as its second argument. Never guess it from the data.
- Never catch the mistake of a name by a cast. When the name is newer than the package, add it to `names`.

## The setup

```ts
import { dock, follow } from "@priemskiyyy/dock";
import { stripe } from "@priemskiyyy/dock/stripe";

export const webhooks = dock({
  stripe: stripe({
    secrets: [env.STRIPE_WEBHOOK_SECRET],
    events: {
      "invoice.paid": z.object({ customer: z.string(), total: z.number() }),
    },
    follow: {
      customer: follow({
        on: ["customer.subscription.*", "invoice.paid"],
        data: z.object({ customer: z.string() }),
        id: ({ customer }) => customer,
      }),
    },
  }),
});
```

```ts
app.post("/webhooks/stripe", ({ req }) => jobs.webhooks.stripe(req.raw));
```

The address only stores. A worker does the work, in the same process or in another:

```ts
const worker = relay.worker({ webhooks: { stripe: { ... } } });

worker.start();
```

## The handlers

| Place                                      | Is                                                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `webhooks.stripe["invoice.paid"]`          | `(data, { event, job, finish, later, fail, signal })`, once for each event                                                                              |
| `webhooks.stripe.follow.customer.look`     | `({ id }, tools)`: ask how it is now and save it. Never twice at once for one id                                                                        |
| `webhooks.stripe.follow.customer.everyone` | the ids of all whom you follow, from your table: a list, a cursor or an async generator. Somebody new whose first event was lost is only at the sender  |
| `webhooks.stripe.missed`                   | what their API lists `since`, for these `types`, as they list it. `null` when you can live without. Only for Stripe, and only for the names in `events` |

## Something is wrong

| What you see                                         | Why                                                                                                                               |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| always 401 `wrong signature`                         | the body was read or changed before, or the secret belongs to another address                                                     |
| 401 `no signature`                                   | somebody else asks, or a proxy drops the header                                                                                   |
| 401 `too old`                                        | the clock of this machine is wrong by more than five minutes, or somebody sends an old request again                              |
| 413 `too large`                                      | more than `largest`. Without it, as much as this sender sends, or a million bytes                                                 |
| 503 `unavailable`                                    | nothing was stored. `onReceive` is given the error. They send it again                                                            |
| `ignored`                                            | nobody listens to this type. Switch it off at the sender, or add it                                                               |
| `found`                                              | it happened and never came. Look at the page of the sender whether the address is still switched on                               |
| a job in `failed`: "changed the shape"               | fix the schema, deploy, then `jobs.webhooks.replay()`                                                                             |
| a job in `failed`: "It came before you asked for it" | the event was stored without its `envelope`. Make that schema `.optional()` for as long as such events are there, then `replay()` |
| nothing for days                                     | after the fix: `jobs.webhooks.again({ since })`. It goes back as far as `keep`                                                    |
