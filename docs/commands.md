# Commands

`@priemskiyyy/relay-cli` brings the command `relay`. It asks PostgreSQL with the client of your app, so it needs to know where your `Relay` is. Write a `relay.config.ts` beside your `package.json`:

<!-- examples/shop/relay.config.ts -->

```ts
export { relay } from "src/relay";
```

This app has `paths` for `src/*` in its `tsconfig.json`. Without them write `"./src/relay"`.

Node 22.18 or newer reads that file and your app as they are. Files without their ending are found, `.ts` or `.js`, and so are an `index` in a folder and the `paths` of your `tsconfig.json`. An app that needs more than that, such as enums or JSX, brings its own loader: `NODE_OPTIONS="--import tsx" pnpm exec relay doctor`.

Run it with `pnpm exec relay`, `npx --no-install relay` or `bun run --bun relay`. **Not with `npx relay` or `bunx relay`**: where the package is not installed, they fetch one of somebody else that is called `relay`, and has no command.

The command sees the same environment as your app, so it asks the database that your app would ask.

It ends with 0 when all is fine, with 1 when there is something to look at, and with 2 when it could not do what you asked.

## What is wrong

```text
$ relay doctor
ok     PostgreSQL 16.4 has the table `jobs` with its 3 indexes
ok     12,408 waiting, 320 of them due, 0 running
LATE   photos.resize: 318 due, the first 41 minutes ago, and nobody works on them. Does a machine do `photos`?
FAILED billing.sendInvoice: 7 failed for good. `relay replay billing.sendInvoice` shows why
ORPHAN mails.hello: 2 waiting, 0 running, 0 failed, and no job has this name. Was it renamed? Write `was: ["mails.hello"]`. Was it removed? Delete its rows
note   1,204,311 done for more than 30 days. `relay.forget({ after: "30d" })` removes them
```

It only reads, so a deploy can ask it. A word in capitals makes it end with 1.

`TABLE` is about the table itself: a column or an index is missing, or something was added that stops every order.

`LATE` is about jobs that are due for more than a minute while none of their kind runs and none has ended in the last minute. After a `replay` it can say so for the few seconds until a worker has looked.

`ORPHAN` is about jobs that your app does not know, because somebody [renamed](care.md#another-name) or [removed](care.md#a-job-that-is-gone) them.

A `note` about rows of before says that PostgreSQL cannot clear the table away, most often because a transaction is open since hours. [Every job is slower](postgres.md#what-it-costs) until it ends.

`LEVEL` is about the isolation level of your transactions, which [PostgreSQL](postgres.md) has as a default that somebody can change.

It walks through the whole table once. With two million jobs that takes a third of a second.

## Why a job does not run

Name it by its key or by its id.

```text
$ relay why billing.sendInvoice o1
billing.sendInvoice 4711, key o1
  waits for its try number 3, in 38 seconds
  the last reason: connect ECONNREFUSED smtp.shop.test
$ relay why photos.resize 981
photos.resize 981
  was due 1 minute ago, and its lane "album 7" is full: 2 of 2 are running
```

The key of a webhook is its sender and its id, and never the id alone: `relay why webhooks stripe:evt_1`. A look at somebody whom you [follow](webhooks.md#two-kinds) has the sender, the topic and the id: `relay why webhooks.follow stripe.customer:cus_1`.

A key finds its job for as long as it keeps others away: with `until: "done"` until the job is over, and with `until: "started"` until it starts. After that only its id finds it.

## Decide about the failed ones

`replay` takes them again. It shows why they failed, and asks before it takes them all.

```text
$ relay replay billing.sendInvoice
7 failed for good:
  5  the order is gone (first: o1)
  2  no answer from smtp (first: o4)
Take them again? [y/N]
```

- `first` is the key of the first one, or its id when it has no key: `relay why billing.sendInvoice o1` says more about it.
- `--reason "no answer"` takes only those with this text in their reason.
- A key or an id takes one, shows it, and does not ask: `relay replay billing.sendInvoice o1`. With `until: "done"` or `"started"` a job that failed has no key any more, so take its id. When it is the key of one and the id of another, it takes none and says so.
- `--yes` does not ask, for a script.

`dismiss` is written in the same way, and does the opposite: nobody does them any more, and `doctor` is silent about them. It cannot be taken back, so it dismisses just those that it showed, and not what fails while it asks.

```text
$ relay dismiss billing.sendInvoice --reason "the order is gone"
5 failed for good:
  5  the order is gone (first: o1)
Dismiss them? Nobody can take them again. [y/N]
```

## For a program

With `--json` every command answers with one JSON and nothing else: what your app says when it starts goes to stderr. Only what writes past `process.stdout` still stands before it, such as a program that your app starts, or `pino-pretty` in a thread of its own: let that write to stderr. A program is never asked, so to `replay` or `dismiss` all of a job it needs `--yes`. Without it nothing changes, the command ends with 2, and you still read what has failed. **With a key or an id it takes that one at once**, as it always does.

```text
$ relay replay billing.sendInvoice --json
{
  "ok": false,
  "error": "nobody is here to answer. Add `--yes`.",
  "job": "billing.sendInvoice",
  "failed": 7,
  "reasons": [
    { "reason": "the order is gone", "count": 5, "first": "o1" },
    { "reason": "no answer from smtp", "count": 2, "first": "o4" }
  ],
  "again": 0,
  "next": []
}
```

- `ok` is true when the command ends with 0, `error` says why it could not run, and `next` is a list of what to do now.
- `doctor` has its lines as `findings`, each with the `label`, the `job` and the `text`, and the numbers of every job under `jobs`: `waiting`, `due`, `late`, `running` and `failed`. `late` is how long the oldest one that is due waits, in milliseconds.
- `why` has a list `found`, each with its `id`, `key`, `lane`, `state`, `attempt`, the last `reason`, and `why` in words. The time is in milliseconds from now and negative when it is over: `starts` of one that waits, `ends` for the try of one that runs, `ended` of any other.
- `replay` has all reasons, and not only the ten that fit on a screen. `again` is how many wait again, also when it broke in the middle. It is `null` when nobody could count them any more, because the database is gone. `dismiss` says the same, and its number is `dismissed`.

## Try a webhook

It sends what the sender would send, signed with the first secret of your own [`webhooks`](webhooks.md). So your server takes it as a real one, and needs no switch for tests.

```text
$ relay hooks send stripe invoice.paid ./paid.json --to http://localhost:3000/webhooks/stripe
stripe invoice.paid made_up_1f0c...: 200 queued
```

The file has in it what the event says, or the whole event as its sender wrote it. With `-` it reads what is piped in. It gets a new id each time, also when the file has one, or the second one would be a `duplicate`. `--id` sends the same one again. [What stands around the event](webhooks.md#whose-event-is-it) comes from the whole event, or from a file of its own: `--envelope shop.json`. Shopify writes it into headers, so there it is `{ "x-shopify-shop-domain": "ada.myshopify.com" }`.

Say once in your `relay.config.ts` where your server listens, and you need no `--to`:

<!-- examples/webhooks/relay.config.ts -->

```ts
export { relay } from "src/relay";

/** Where the server listens on this machine. The name of the sender comes behind it. */
export const address = "http://localhost:3000/webhooks";
```

It goes only to this machine, whatever you say. A name like `shop.localhost` has to lead here, too. A made up event may do real things elsewhere. Your workers here do it like any other, so look at which keys they have.

When something is wrong, it says so, and what to do now:

```text
$ relay hooks send stripe invoice.paid ./paid.json
stripe invoice.paid made_up_77ab...: 200 queued
-> Your schema does not take it, so the job fails: total: Invalid input: expected number, received string
```

## A storm

```text
$ relay hooks storm stripe invoice.paid ./paid.json --events 3000 --at-once 100
3000 events of stripe, each 2 times, 100 at once: 3000 queued, 3000 duplicate
50 forged ones: 50 refused
618 answers a second. Half of them in 160.0 ms, 99 of 100 in 229.4 ms, the slowest in 320.6 ms
Each was taken once, and nobody else was believed.
```

It sends each event several times and in any order, with forged ones between them, and it knows what has to come back: one job for each event, `duplicate` for each copy, and `refused` for whatever is forged. It ends with 1 when that is not so. `--times` and `--forged` say how many.

That is the way in. What your work does with it, in every order, is for [`anyOrder` and `storm` in your tests](webhook-testing.md).

## Learn a schema

```text
$ stripe events list --type invoice.paid | relay hooks learn invoice.paid --only customer,total,status
"invoice.paid": z.object({
  customer: z.string(),
  total: z.number(),
  status: z.string(), // so far: open, paid
}),
```

It reads events in files or from `|`: one, a list, a page of a list, or one in each line. A field that some of them do not have is `.optional()`. The words of a `status`, a `type` and the like are told in a comment when they come again, and never become a closed list, because a new word would stop your jobs.

`--envelope` writes the schema of [what stands around the events](webhooks.md#whose-event-is-it) instead, for example `--envelope --only account`.

Real events have real people in them. Only field names and such words are written, and nothing leaves this machine.

## What do you wait for in vain?

```text
$ stripe webhook_endpoints list --live | relay hooks check stripe
https://shop.example/webhooks/stripe: not switched on, and you wait for it: invoice.payment_failed
https://shop.example/webhooks/stripe: of customer.subscription.* only these are switched on: customer.subscription.updated. Are these all that you need?
https://shop.example/webhooks/stripe: switched on, and nobody listens: charge.updated
```

It ends with 1 when no address is switched on with all that you wait for. Which events a star stands for is known to the sender alone, so for a star it shows what is switched on, and you decide.

The same with GitHub: `gh api repos/you/app/hooks | relay hooks check github`. The command itself asks nobody and needs no key.

## After a long outage

`relay hooks again --since 3d` asks the senders that have a list for events that never came, and looks at everybody whom you follow. Without `--since` it does only the second. `--since` also takes a day, like `2026-12-24`, and goes back as far as [`keep`](webhooks.md#what-you-hear). Your workers do it, and what they find goes to `onReceive`. With `--since` it ends with 1 when none of your senders has such a list.
