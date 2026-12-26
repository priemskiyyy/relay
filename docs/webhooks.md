# Webhooks

A webhook comes twice, late, in the wrong order, or never. `@priemskiyyy/dock` puts them among your jobs: each one is checked, stored, answered, and then done by a worker. When your database is away, they are told to send it again.

`dock` and `follow` come from the package itself, and each sender from [an entry of its own](webhook-senders.md):

<!-- examples/webhooks/src/webhooks.ts -->

```ts
import { dock } from "@priemskiyyy/dock";
import { github } from "@priemskiyyy/dock/github";
import { stripe } from "@priemskiyyy/dock/stripe";
```

## Two kinds

Ask one question about each: **can I ask for it later?**

- **`events`**: no. An invoice was paid, somebody wrote. Your handler does each once.
- **`follow`**: yes. A customer, a subscription, a repository: whatever you keep a copy of. An event says only _whom_ it is about, and your `look` asks how it is now. So the order no longer matters, and neither does what the event said.

<!-- examples/webhooks/src/webhooks.ts -->

```ts
export const senders = {
  stripe: stripe({
    secrets: [readSecret("STRIPE_WEBHOOK_SECRET")],
    // What happens once, and nobody can ask for later.
    events: {
      "invoice.paid": z.object({ customer: z.string(), total: z.number() }),
    },
    // What you keep a copy of.
    follow: { customer },
  }),
```

`readSecret` is a function of this app. It reads the environment, and throws when nothing is there.

The senders go into `dock`, and what comes out goes among your jobs.

<!-- examples/webhooks/src/webhooks.ts -->

```ts
export const webhooks = dock(senders);
```

`follow` takes names, or the beginning of some with a star. A name that Stripe does not have does not compile.

<!-- examples/webhooks/src/customer.ts -->

```ts
export const customer = follow({
  on: ["customer.subscription.*", "invoice.paid", "invoice.payment_failed"],
  data: z.object({ customer: z.string() }),
  id: ({ customer: id }) => id,
});
```

In your schemas, take only the fields that you use. One with everything in it breaks some day.

## The address

They are jobs like all others, and each sender is a function from a `Request` to a `Response`, as Hono, Next.js, Bun, Deno, Cloudflare Workers and others have them. Its name is stored with its events, so a new name is a new sender.

<!-- examples/webhooks/src/relay.ts -->

```ts
export const relay = new Relay({
  store: postgres({ sql }),
  jobs: { webhooks },
});
```

<!-- examples/webhooks/src/server.ts -->

```ts
const { stripe, github, whatsapp } = jobs.webhooks;

export const server = new Hono()
  .post("/webhooks/stripe", ({ req }) => stripe(req.raw))
  .post("/webhooks/github", ({ req }) => github(req.raw))
  // Meta asks with GET first whether this address is yours.
  .on(["GET", "POST"], "/webhooks/whatsapp", ({ req }) => whatsapp(req.raw));
```

A server of Node has no `Request`. [`@hono/node-server`](https://github.com/honojs/node-server) makes one, and gives the body on piece by piece:

<!-- examples/webhooks/src/node.test.ts -->

```ts
const receive = getRequestListener(jobs.webhooks.stripe);
```

Call it with the request and the response of `createServer`. With Express it is `app.post("/webhooks/stripe", receive)`, above `express.json()`. Fastify reads the body itself. In a scope of its own, take its parsers away with `removeAllContentTypeParsers()`, and add one for `"*"` that reads nothing: `(request, body, done) => done(null)`. Then call `reply.hijack()`, and give `receive` the `request.raw` and the `reply.raw`.

**Give Dock the request itself.** They sign the bytes. When a body parser in front writes them anew, every signature is wrong. When it has only read them, nothing is left for Dock: the answer is 503, and your log says why.

| Answer                           | Status             | They          |
| -------------------------------- | ------------------ | ------------- |
| `queued`, `duplicate`            | 200                | are done      |
| `ignored`: nobody wants it       | 200                | are done      |
| `refused`                        | 400, 401, 405, 413 | are told why  |
| `unavailable`: nothing is stored | 503                | send it again |

The answer is JSON, such as `{ "answer": "refused", "reason": "wrong signature" }`:

| Reason                                       | Status |
| -------------------------------------------- | ------ |
| `no signature`, `wrong signature`, `too old` | 401    |
| `unreadable`                                 | 400    |
| `too large`                                  | 413    |
| `this address takes POST`                    | 405    |

A database that does not answer at all is away only when your client gives up. postgres.js gives up on a new connection after 30 seconds, or its `connect_timeout`, and on an open one much later. The sender gives up before that, and comes back.

What nobody wants is forgotten. So deploy the code that knows an event first, and then switch it on at the sender.

## The work

<!-- examples/webhooks/src/work.ts -->

```ts
export const work = ({ stripe, db, mail }: Services): Work => ({
  webhooks: {
    stripe: {
      "invoice.paid": async ({ customer, total }, { event }) => {
        await mail.send({
          to: customer,
          subject: `Thank you for ${total / 100} €`,
          key: event.id,
        });
      },
      missed: (asked) => stripe.listEvents(asked),
      follow: {
        customer: {
          look: async ({ id }, { finish }) => {
            const plan = await stripe.planOf(id);

            await finish((tx) => db.savePlan(tx, { id, plan }));
          },
          everyone: () => db.customerIds(),
        },
      },
    },
```

- A handler gets what your schema read, [all tools of a job](work.md), and `event` with its `id`, `type` and `at`. It may run twice like every job, so give `event.id` to other services as their key. One function for many events is a `Handler` of Relay: `Handler<Invoice, Transaction, { event: EventInfo }>`.
- **`look`** never runs twice at once for the same customer, so no older answer is saved after a newer one. Ten events that come before it starts are one look.
- **`everyone`** gives the ids of all whom you follow: a list, a cursor or an async generator. Once a day each of them is looked at, whether something came or not. Your own table is enough to keep the copies right. Somebody new whose first event was lost is not in it, so when that matters, list them at the sender.
- **`missed`** gives what Stripe itself has listed `since`, as Stripe lists it. It is asked for the names in `events`, and never for those in `follow`: for them there is `everyone`. What never came is done now, and you hear of it. What is older than `since` is left alone. The list may take an hour. `null` says that you can live without. Only who has such a list is asked for one, and today that is Stripe.

A handler that is missing does not compile, and is told when the worker starts.

**It may be faster than you.** Whoever sends a mail or takes money saves the id a moment later, and the webhook about it may be here before. That is not wrong, only too early: `later` tries again and costs no retry. Somebody else may use the same account, so do not wait forever. In a simulation [`Date` has to stand still too](testing.md#time).

<!-- examples/webhooks/src/mails.ts -->

```ts
const answer = await confirm({ id }, { status });

if (answer.status === "recorded") {
  return;
}

// Whoever sends a mail saves its id a moment later, and Resend may be faster.
if (event.at !== null && Date.now() - event.at.getTime() < ONE_HOUR) {
  later("10s");
}

fail(`Nobody here has sent the mail ${id}.`);
```

`await client.events.list(…)` is only the first page. Give the list back without `await`, and Dock reads all of it.

## Whose event is it?

Some senders say that around the event, and not in its data: the `account` with Stripe Connect, the `team_id` of a Slack workspace, the shop in the headers of Shopify. Ask for it with a schema, and `event.envelope` has it. A `follow` reads it with a schema of its own.

<!-- examples/webhooks/src/accounts.ts -->

```ts
/** Whose event it is stands around it, and not in its data. */
const envelope = z.object({ account: z.string() });

/** A platform with Stripe Connect hears of all accounts at one address. */
export const platform = dock({
  connect: stripe({
    secrets: [readSecret("STRIPE_WEBHOOK_SECRET")],
    envelope,
    events: { "invoice.paid": z.object({ total: z.number() }) },
    follow: {
      customer: follow({
        on: ["customer.updated"],
        data: z.object({ id: z.string() }),
        envelope,
        // Two accounts are two shops, and each asks for its own customers.
        id: ({ id }, { account }) => `${account}/${id}`,
      }),
    },
  }),
});
```

<!-- examples/webhooks/src/accounts.test.ts -->

```ts
"invoice.paid": async ({ total }, { event }) => {
  const { account } = event.envelope;

  revenue.set(account, (revenue.get(account) ?? 0) + total);
},
```

It is the event as they write it, without the data: with Stripe, `data.previous_attributes` is there too. Who does not ask is told nothing, and nothing of it is stored. An event that came before you asked fails and says so, unless your schema can live without it. So when you begin to ask in an app that runs already, write `.optional()` behind the schema for the first deploy. [Which sender says what there](webhook-senders.md#what-stands-around-an-event).

**With Stripe Connect, ask each account for what never came.** [Stripe lists](https://docs.stripe.com/api/events/list) only the events of the account that asks, so your own list has none of the others.

<!-- examples/webhooks/src/accounts.ts -->

```ts
const hasLeft = (error: unknown) =>
  z.object({ code: z.literal("account_invalid") }).safeParse(error).success;

/** Stripe lists the events of one account at a time, so it is you who knows whose they are. */
export const listLost = ({ accounts, listEvents }: Stripe) =>
  async function* (asked: { since: Date; types: string[] }) {
    for await (const account of accounts()) {
      try {
        for await (const event of listEvents(asked, account)) {
          yield { ...event, account };
        }
      } catch (error) {
        // Who has disconnected is no reason not to ask the others.
        if (!hasLeft(error)) {
          throw error;
        }
      }
    }
  };
```

That is `missed: listLost(stripe)`.

## What you hear

<!-- examples/webhooks/src/options.test.ts -->

```ts
const webhooks = dock(senders, {
  onReceive: (note) => {
    count(note.answer);

    if (note.answer === "found") {
      alarm(`${note.sender} never delivered ${note.event.id}`);
    }

    if (note.answer === "unavailable") {
      alarm(`${note.sender} has to send again: ${note.error}`);
    }
  },
  again: "6h",
  keep: "30d",
  largest: 5_000_000,
});
```

- **`found`** means that something happened an hour ago or longer, and never came. When there are many, look at their page: the address may be switched off.
- Without `onReceive`, `found` and `unavailable` go to the console, and once an hour a refusal that may be your mistake, such as a wrong secret. Some clients, such as Drizzle, write the whole webhook into the message of their error. When nobody may read that in your logs, say here what to print.
- **A handler that gives up is not told here.** It is tried again 12 times in about 40 minutes, and then kept as failed. Nobody sends it again. The worker writes it to the console, or tells its `onError`: [what failed](care.md#what-failed).
- **`again`**: how often everybody is looked at, and lost events are searched. `"1d"`.
- **`keep`**: how long an event is known after it is done. `"90d"`, and at least a day and twice `again`. A search goes back no further, because what is forgotten would be done again. The row itself stays until you [`forget`](care.md#old-rows) it, with what the event said.
- **`largest`**: bytes of a body. Dock stops reading there. Without it, each sender has its own: GitHub sends up to 25 MB, Linear 5, WhatsApp 3, Twilio 5 because it does not say, and all others may send a million bytes. How long a slow body may take is up to your server.
- `retry` and `timeout` are those of [a job](jobs.md#lanes-retries-and-time). [`was`](care.md#another-name) is the name that these webhooks had among your jobs before.

## When something is wrong

**The shape changed.** The event is kept as failed, with the place. Fix the schema, deploy, and replay. To send it again from their page does not help, because Dock has it already.

<!-- examples/webhooks/src/options.test.ts -->

```ts
const failed = await jobs.webhooks.failed();

expect(failed[0]?.reason).toContain("stripe changed the shape of");

await jobs.webhooks.replay();
```

**What became of one?** [`relay why webhooks stripe:evt_1`](commands.md#why-a-job-does-not-run) says it.

**You were away for days**, or begin with Dock and want what came before:

<!-- examples/webhooks/src/options.test.ts -->

```ts
await jobs.webhooks.again({ since: new Date("2025-12-24T00:00:00Z") });
```

It goes back as far as `keep`.

**The secret changes.** Give both, the new one first: `secrets: [next, current]`. Take the old one out when they no longer use it. One that is empty, such as a missing variable, stops the start and not the first webhook.

**The signature is always wrong.** Something reads the body before Dock, or the secret belongs to another address. At Stripe each address has its own, and `stripe listen` has one more.

**During a deploy** a machine with the old version may take a webhook that only the new one knows. It leaves it to the others for an hour. A name that is new in `events` is searched from the next daily look on: what is older may have been done by another program.

More: [the senders, and how to write one](webhook-senders.md), and [how to test all of this](webhook-testing.md). [The command](commands.md) sends one to your server on this machine.
