# Testing

`simulate` takes the same work as your server. Only the world is fake, and its time moves when you say so.

<!-- examples/shop/src/work.test.ts -->

```ts
const start = () => simulate(relay, { world, work });
```

`world` makes your services anew for each test, and `work` is the function that takes them. No database is needed, unless you want [your own SQL](#with-your-own-sql) in it. The jobs wait in memory, by [the same laws](another-client.md) as in PostgreSQL.

<!-- examples/shop/src/work.test.ts -->

```ts
test("the invoice goes out once", async () => {
  await app.jobs.billing.sendInvoice({ order }, none);

  expect(await app.jobs.billing.sendInvoice({ order }, none)).toEqual({
    status: "duplicate",
  });

  await app.run();
```

- `app.jobs` orders in the simulation.
- `app.receive` sends what a sender would send, when there are [webhooks](https://github.com/priemskiyyy/dock/blob/main/docs/webhook-testing.md).
- `app.run()` does everything that is due.
- The clock starts on 1 January 2026, at midnight in UTC. `app.advance("3d")` lets time pass, and does what is due on the way. Chance stands still: a retry comes back exactly when its `retry` says.
- `app.world` is what your fakes remember.

## Time

A simulation begins on 1 January 2026, and only `advance` moves its time. `Date.now()` is not part of it. So where your own code reads the clock, let the clock of your test runner begin there too, and move it with `advance`:

<!-- examples/guide/src/work.test.ts -->

```ts
vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00Z") });
```

## A fake that rolls back

In a simulation, `tx` is a transaction in memory. When it fails, it runs what is in `tx.undo`, the last one first. So a fake database says there how to take its row back, right after it has written it. When the transaction is over by then, the row is taken back at once and the write throws, as PostgreSQL would. Say it after the write and not before, or it takes back the row of somebody else. `MemoryTransaction` comes from `@priemskiyyy/relay/testing`.

<!-- examples/shop/src/work.test.ts -->

```ts
// In a simulation the transaction is one in memory, and says what to do when it fails.
markSent: async (tx: TransactionSql | MemoryTransaction, id) => {
  invoiced.push(id);

  if ("undo" in tx) {
    tx.undo.push(() => invoiced.pop());
  }
},
```

## attack

<!-- examples/shop/src/work.test.ts -->

```ts
test("whatever goes wrong, one email and one row", async () => {
  await app.attack({
    act: ({ jobs }) => jobs.billing.sendInvoice({ order }, none),
    check: ({ world: { sent, invoiced } }) => {
      expect(sent.size).toBe(1);
      expect(invoiced).toEqual(["o1"]);
    },
  });
});
```

`attack` does `act` again and again, each time in a new world with other trouble at every step of the work:

- a service fails, its answer is lost, or it takes too long,
- `finish` is not saved, or it is saved and nobody hears about it,
- the worker dies before a step, or after it.

There are up to two troubles in one story, and `troubles` says otherwise. Each step makes many more stories. Some hundred take a second or a few, and long work with many services can need more than the 5 seconds that Vitest gives a test. 30 days pass after `act`, so everything that can be tried again was tried. No schedule runs by itself in these days, or each attack would also be one of every schedule. To attack one, `act` calls its `now()`. The shortest stories come first, and the first that ends badly is the message of your test:

```text
emails: expected 2 to be 1

  1. db.order
  2. mail.send, but its answer is lost
  3. "waiting" is saved
  4. db.order
  5. mail.send
  6. finish
  7. "done" is saved
```

A call of a service is one step, also of one that another call gave you, like `pool.connect()`. A call that is given the transaction is part of `finish`, and no step of its own.

`check` must hold in every one of these worlds. What a retry cannot save, for example a service that fails more often than the job is tried, is part of them too, once you ask for so many troubles.

## Work that orders more work

`world` is given the jobs of the simulation. So a handler takes `jobs` from its services, like everything else that it needs, and not from the file of your `relay`: there they order in the real store.

<!-- examples/guide/src/albums.test.ts -->

```ts
const work = ({ jobs, disk }: Services): WorkOf<typeof relay> => ({
  album: async ({ photos }, { finish }) => {
    const orders = photos.map((photo) => ({ photo }));

    await finish((tx) => jobs.photo.many(orders, { tx }));
  },
  photo: ({ photo }) => disk.shrink(photo),
});
```

<!-- examples/guide/src/albums.test.ts -->

```ts
const app = simulate(relay, {
  world: (jobs) => {
    const small = new Set<string>();
```

On the server, `jobs` is `relay.jobs`. Order in `finish`, as here, and the orders are there once. Without it, `attack` shows a worker that dies in between, and orders all of them again.

## With your own SQL

A fake database proves nothing about your SQL. With `tx: "real"`, the database of your relay begins the transaction of `finish`, and your handlers write in it as on the server. The jobs still wait in memory, because no real clock can be moved. The end of a job and its rows are kept together all the same, or neither.

<!-- examples/shop/src/database.test.ts -->

```ts
const app = simulate(relay, { world, work, tx: "real" });
```

A world begins empty, and your database does not. So `act` empties it, each time:

<!-- examples/shop/src/database.test.ts -->

```ts
test("whatever goes wrong, one email, and the invoice is in the table", async () => {
  await app.attack({
    act: async ({ jobs }) => {
      await sql`truncate orders`;
      await sql`insert into orders (id, email) values ('o1', 'ada@shop.test')`;
      await jobs.billing.sendInvoice({ order: { id: "o1" } }, { tx: "none" });
    },
    check: async ({ world: { sent } }) => {
      expect(sent.size).toBe(1);
      expect(
        await sql`select id from orders where invoiced_at is not null`,
      ).toEqual([{ id: "o1" }]);
    },
  });
});
```

- Point your relay to a database for tests, for example with [PGlite](postgres.md). `act` empties its tables.
- `now()` in your SQL is the real time, and not the one of the simulation.
- **Give the handlers their database through the world, like every other service.** Only what goes through the world is a step where something goes wrong. A handler that takes `sql` from a file writes its rows, but an attack never lets it die between two of them. The world may have functions of yours, or the client itself, as in `world: () => ({ db })`. Then each query is a step, and a story names it `db.insert.values()`.
- **When a worker dies, what its handler waits for fails**, and nothing that it asks the world for is done any more. So it can end what it has open. A transaction that it began through the world, as in `db.transaction(async (tx) => ...)`, is taken back in any case. With one that it began beside the world, your own code decides: when it catches the error and commits, the rows are saved.
- A connection that a handler takes by hand, as with `pool.connect()`, `sql.reserve()` or `db.startTransaction()`, is the real one. Its queries are no steps, and it can be given back at any time. Only what a dead worker commits does not arrive.
- An order takes the `tx` of `finish` or `"none"`. One that your code began itself is refused, because the simulation would not hear how it ends.
- With a savepoint you can take back a part of `finish`. Your database forgets the orders of that part then, and the simulation does not.
- A simulation does one job after the other here, and in memory up to ten at once.
- It tells more than a hundred stories, each with a few questions to your database. A pause of your own inside of a handler, of more than a quarter of a second, looks like waiting for a lock: a slow worker goes on then, and the attack finds less. Give the test more time when that one is slow. A handler that calls a service while it has a transaction open takes the longest: a quarter of a second for each story in which one worker waits for the lock of a slow one.

## What it cannot do yet

The handlers of Effect do not run in a simulation: give them their services in a test of Effect.

No time passes inside of a try. A handler that waits for its `signal`, or for a long timer of its own, never ends in an attack, and the attack says so.

Next: [looking after it](care.md).
