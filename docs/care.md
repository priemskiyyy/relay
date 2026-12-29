# Looking after it

## What failed

A job that failed for good is kept, with the reason, until somebody decides about it.

<!-- examples/guide/src/care.test.ts -->

```ts
const failed = await jobs.mails.welcome.failed();

const lines = failed.map(
  ({ id, at, attempt, reason }) =>
    `${id} failed at ${at.toISOString()}, in try ${attempt}: ${reason}`,
);

await jobs.mails.welcome.replay();
```

`failed()` gives the first hundred, the oldest first. Each has its `id`, `key`, `input`, `attempt`, `reason`, and the time `at` which it failed. The `input` is `unknown`, because it may have failed just for not fitting the schema.

`replay` takes them again. When a job is not wanted any more, `dismiss` says so:

<!-- examples/guide/src/care.test.ts -->

```ts
const old = failed.filter(({ at }) => at < yesterday);

for (const { id } of old) {
  await jobs.mails.welcome.dismiss(id);
}
```

Nobody does a dismissed job any more, and it cannot be replayed. From then on it is like one that is done: a key that it still has goes on telling a duplicate, and [`forget`](#old-rows) removes it by the same rules.

Without an id, both mean all that failed. `replay(undefined)` and `dismiss(undefined)` are refused, so that a search that found nothing does not mean everything. From a terminal it is [`relay replay` and `relay dismiss`](commands.md#decide-about-the-failed-ones).

**The worker tells it.** Without `onError` it writes one line to `console.error`, with the name, the id and the reason. With `onError` you decide, and you get the error itself:

<!-- examples/guide/src/care.test.ts -->

```ts
onError: (error, { during, job }) => {
  if (during === "job") {
    alarm(`${job.name} ${job.id} failed for good`, error);
  }
},
```

A try that is not the last one says nothing. A machine that dies in the last try cannot tell it, so the next worker that looks does, as soon as the job was held for its `timeout` and five seconds. The reason begins with `WORKER_LOST`. When no worker is left, nobody looks. [`relay doctor`](commands.md#what-is-wrong) ends with 1 when something has failed or waits for too long, so let a schedule ask it as well.

## Another name

A job is stored under its place in the tree, such as `mails.hello`. When it moves, `was` says what it was called, and what waits under the old name is done under the new one.

<!-- examples/guide/src/care.test.ts -->

```ts
const relay = new Relay({
  store,
  jobs: { letters: job({ input, was: ["mails.hello"] }) },
});
```

A worker looks for the old names when it starts, and then once a minute. So what an old machine orders during a deploy may wait that long.

**Stop the old workers before the new ones start**, when a job may never be done twice, or its lane has an `atOnce`. An old worker knows only the old name. While both work, it can do again what is `unique` and done under the new one, and each name has an `atOnce` of its own. The machines that only order may be of both versions.

A [`dock`](https://github.com/priemskiyyy/dock/blob/main/docs/webhooks.md) has several jobs, and takes the old name of all of them: `dock(senders, { was: ["hooks"] })`.

Forgot it? `orphans` lists what waits and nobody does. Ask it after each deploy, or let [`relay doctor`](commands.md#what-is-wrong) do it.

<!-- examples/guide/src/care.test.ts -->

```ts
const orphans = await forgetful.orphans();
```

## A job that is gone

When you take a job out of your code, what waits for it stays, and so does the next run of a schedule. It is an orphan too, and nobody will ever do it. Once no old machine works any more, delete it. The table is yours:

<!-- examples/guide/src/care.test.ts -->

```ts
await sql`delete from jobs where task = 'remind'`;
```

## Another shape

During a deploy, an old machine may take a job whose input has a new shape, and a new machine one with the old shape. The schema refuses it, and it is kept as failed with the reason. Replay it when the deploy is over. For a big change, make a new job and keep the old one until nothing waits for it.

## Old rows

What is done stays in the table, because it tells duplicates. `forget` removes what was done longer ago than this and no longer tells one. A job with `until: "forever"` always tells one, so it stays. A [webhook](https://github.com/priemskiyyy/dock/blob/main/docs/webhooks.md) tells one for 90 days. What failed stays too, until you dismiss it.

<!-- examples/guide/src/care.test.ts -->

```ts
const removed = await relay.forget({ after: "7d" });
```

It is a good job for `every("day", ...)`.
