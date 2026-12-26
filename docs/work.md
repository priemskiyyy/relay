# Work

A handler gets its input, already read by your schema, and a few tools.

| Tool                    | Means                                                                             |
| ----------------------- | --------------------------------------------------------------------------------- |
| return                  | done                                                                              |
| throw                   | try again, and wait longer each time                                              |
| `finish((tx) => ...)`   | save your rows and the end of the job together                                    |
| `later("5m")`           | too early. Costs no retry                                                         |
| `fail("why")`           | trying again will not help. [Kept, and can be replayed](care.md#what-failed)      |
| `job.id`                | the key for other services, the same in every try, and no other job has it        |
| `job.attempt`, `isLast` | which try this is, and whether it is the last                                     |
| `signal`                | aborted when the try takes too long. What goes on after that is no longer the job |

## finish

**A job may run twice.** A worker can die after its work and before it said so. With `finish`, your rows and the end of the job are one transaction, so they are written once, whatever happens.

<!-- examples/shop/src/billing.work.ts -->

```ts
await finish((tx) => db.markSent(tx, order.id));
```

It needs the same database as your rows. When it comes too late, because the try took too long and another worker has the job by now, it throws a `RelayError` with the code `LOST_JOB`, and saves nothing.

The job is over then. What throws after `finish` is not tried again, and `onError` hears of it. So call other services before it, and not after. What throws beside a `finish`, as in one `Promise.all`, keeps it from being saved, and all of it is tried again.

What you do outside of the database cannot be rolled back. So give `job.id` to the other service as its key. It is a UUID that no other order gets, also none in another database that uses the same account. A job that waits while you copy its database is the same one in both, and keeps its id there.

## later and fail

<!-- examples/guide/src/work.test.ts -->

```ts
const fetchStatement: Work["fetchStatement"] = async (
  { id },
  { finish, later, fail },
) => {
  const { status, url } = await bank.find(id);

  if (status === "gone") {
    return fail("the bank does not know it");
  }

  if (url === undefined) {
    return later("5m");
  }

  return finish(async (tx) => {
    saved.push(url);
    tx.undo.push(() => saved.pop());
  });
};
```

Both throw, so nothing after them runs. They count even when something catches them. (`tx.undo` is how a list in memory joins a transaction in [a test](testing.md).)

## In files of its own

`WorkOf` is the type of all handlers, so that each group can have its own file:

<!-- examples/shop/src/relay.ts -->

```ts
export type Work = WorkOf<typeof relay>;
```

<!-- examples/shop/src/work.ts -->

```ts
export const work = (services: Services): Work => ({
  billing: billing(services),
```

A function of its services is what makes the work testable.

## Workers

<!-- examples/shop/src/startWork.ts -->

```ts
const worker = relay.worker(work(services));

worker.start({ only: [only] });
```

- `only` takes just these groups. The others need a machine too, or their jobs wait.
- `atOnce` is how many jobs run at the same time on this machine, 10 if you do not say.
- `look` is how long to wait before looking again when nothing was due, 200 milliseconds if you do not say.
- `worker.stop()` takes nothing more and waits for what is under way. Call it on `SIGTERM`.
- `worker.drain()` works until nothing is due. For tests, and for a machine that does not stay.

## Traces and errors

<!-- examples/guide/src/work.test.ts -->

```ts
const worker = createWorker(work, {
  around: async (job, run) => {
    const ending = await run();

    log.info(`${job.name}, try ${job.attempt}: ${ending.kind}`);

    return ending;
  },
  onError: (error, { during, job }) => {
    log.error({ error, during, job });
  },
});
```

`around` goes around every try. `ending.kind` is `DONE`, `WAITING` when it is tried again, or `STOPPED` when it failed for good, and the last two have a `reason`. It hears that before the end of the job is saved. So when saving fails, `onError` tells you, and the job may be tried again after a `DONE`. A worker that dies says nothing here.

`onError` hears four things, and `during` says which: `"job"` when a [job has failed for good](care.md#what-failed), `"look"` when the database is away, and `"run"` when the end of a job could not be saved at once, or when something went wrong after `finish`. A worker goes on by itself when the database is back. When a job ends in such a moment, its worker says so again and again, until somebody else may have the job. `stop` does not wait for that, and says it one last time. Without `onError`, all of it goes to `console.error`. Of a job only the reason does, because the error of a client may have its request in it, with your key.

Next: [how to test it](testing.md).
