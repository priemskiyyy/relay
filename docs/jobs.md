# Jobs

## The input is stored

An input is written as JSON, and read again with your schema before the work starts. Whatever your schema would no longer take, or JSON would change without a word, is refused when you order it, in tests too. Examples are `NaN`, a date that does not exist, a `Map`, an `Error`, bytes, a `Promise` that nobody awaited, and `undefined` in a list. A field that is `undefined` or a function is left out. So a date is `z.coerce.date()`, and `z.date()` does not compile. With Zod 3 it is `z.string().pipe(z.coerce.date())`. A schema that takes anything, like `z.unknown()`, also takes what a date or a `Buffer` writes of itself.

<!-- examples/guide/src/jobs.test.ts -->

```ts
const remind = job({
  input: z.object({ day: z.coerce.date() }),
});
```

To `z.coerce.date()` anything can be given, so TypeScript takes a wrong day too, and only the order refuses it. This one takes a date or a text, and nothing else compiles:

<!-- examples/guide/src/jobs.test.ts -->

```ts
const day = z.union([z.date(), z.iso.datetime()]).pipe(z.coerce.date());
```

## The same job twice

`unique` says what makes two orders the same job, and until when. The second order answers `duplicate`, and nothing is written.

<!-- examples/guide/src/jobs.test.ts -->

```ts
const countAlbum = job({
  input: album,
  unique: { by: ({ album: id }) => id, until: "started" },
});
```

| `until`     | A second order is a new job                                                |
| ----------- | -------------------------------------------------------------------------- |
| `"started"` | when the first one starts. For work that looks at everything new each time |
| `"done"`    | when the first one is over, also when it failed for good                   |
| `"7d"`      | this long after the first one is over                                      |
| `"forever"` | never                                                                      |

## Lanes, retries and time

<!-- examples/guide/src/jobs.test.ts -->

```ts
const importRows = job({
  input: z.object({ customer: z.string(), file: z.string() }),
  lane: { by: ({ customer }) => customer, atOnce: 1 },
  retry: { times: 10, first: "30s", longest: "1h" },
  timeout: "10m",
});
```

- **`lane`**: lanes take turns, so one customer with a million rows does not stop the others. `atOnce` limits how many jobs of one lane run together, on all machines.
- **`retry`**: the wait starts with `first`, and doubles each time up to `longest`. By chance each wait gets up to a quarter longer, so that jobs that failed together do not all come back together. Without it a job is tried again 12 times in about 40 minutes, after 1 second at first and 10 minutes at most, so that it outlives a service that is away for some minutes. When only `first` is longer than those 10 minutes, every wait is as long as `first`.
- **`timeout`**: how long one try may take. 30 seconds, if you do not say. A job whose worker died is taken again 5 seconds after that, so do not make it longer than you need.

## Without an order

<!-- examples/guide/src/jobs.test.ts -->

```ts
const cleanUp = every("10m");
const report = every("monday", { at: "08:00", zone: "Europe/Berlin" });
const backUp = every("day", { at: "03:00", zone: "UTC", timeout: "1h" });
```

Exactly one run waits, whatever the number of machines. When no machine was there at the time, that run is done late, and once. The handler is told which run it is, as `{ at }`. `jobs.cleanUp.now()` asks for one more run. A run that fails is tried again like any job, but with less than an hour between two runs only 5 times in half a minute: the next one comes soon. `retry` says it another way.

Where the clocks go forward and skip the time of a run, it comes right after they did. Where they go back and the time comes twice, it is the first of the two.

A deploy that changes the time of a schedule loses no run, with one exception: from 03:30 to 03:00, and the deploy comes between the two. The new time is over then, and the old one is gone, so the next run is the one of tomorrow. The other way round, from 03:00 to 03:30, both are done on that day. While machines of both versions are there, the old time and the new one may both be done. A schedule that gets a new name is done twice in those minutes, when it is one of every minute or less.

## How to order

<!-- examples/guide/src/orders.test.ts -->

```ts
await jobs.billing.sendInvoice({ order }, { tx, in: "1h" });
await jobs.photos.resize({ photo: "tree" }, { tx, at: christmas });
await jobs.photos.resize.many(photos, { tx });

return jobs.billing.sendInvoice.cancel({ order }, { tx });
```

- `many` writes all of them at once, and keeps the order that you gave.
- `cancel` is there for jobs with `unique`. It answers `canceled`, or `too late` when no such job waits for its first try: it has started, or nobody ordered it.
- An order that does not fit its schema throws a `RelayError` with the code `INVALID_INPUT`, and nothing is written.
- Jobs start in the order they were given. With several at once they do not end in it.

To move a job to another time, cancel it and order it again in one transaction:

<!-- examples/guide/src/orders.test.ts -->

```ts
await sql.begin(async (tx) => {
  await jobs.calls.remind.cancel({ call }, { tx });
  await jobs.calls.remind({ call }, { tx, at: tuesday });
});
```

This is right for a job with `until: "started"`: when it has started already, the second order is a new job. With the others the second order is a `duplicate` as long as the first job is at work or keeps its key, so look at its answer.

Next: [the work](work.md).
