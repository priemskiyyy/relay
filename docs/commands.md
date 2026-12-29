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

The jobs of a part have the keys that the part gives them. For a webhook of [Dock](https://github.com/priemskiyyy/dock) that is its sender and its id, and never the id alone: `relay why webhooks stripe:evt_1`. A look at somebody whom you [follow](https://github.com/priemskiyyy/dock/blob/main/docs/webhooks.md#two-kinds) has the sender, the topic and the id: `relay why webhooks.follow stripe.customer:cus_1`.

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

## Webhooks

They are jobs too, so everything above is true for them. [The command `dock`](https://github.com/priemskiyyy/dock/blob/main/docs/commands.md) does the rest: it sends one to your server on this machine, or thousands, learns a schema from real ones, and says what you wait for in vain. It reads the same `relay.config.ts`.
