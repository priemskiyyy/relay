# PostgreSQL

## Your client

A transaction is always the one of your own client. Only the way to begin it differs.

With [postgres.js](https://github.com/porsager/postgres), and with `sql` of [Bun](https://bun.sh/docs/api/sql), the store is `postgres({ sql })`:

<!-- examples/shop/src/server.ts -->

```ts
await sql.begin(async (tx) => {
  await tx`insert into orders (id, email) values (${id}, ${email})`;
  await jobs.billing.sendInvoice({ order: { id } }, { tx });
});
```

With [pg](https://node-postgres.com), the store is `pg({ pool })` from `@priemskiyyy/relay-postgres/pg`:

<!-- examples/guide/src/clients.test.ts -->

```ts
await client.query("begin");
await client.query("insert into orders (id) values ($1)", [order.id]);
await jobs.ship({ order: order.id }, { tx: client });
await client.query("commit");
```

With [Kysely](https://kysely.dev), the store is `kysely({ db })` from `/kysely`:

<!-- examples/guide/src/clients.test.ts -->

```ts
await db.transaction().execute(async (tx) => {
  await tx.insertInto("orders").values(order).execute();
  await jobs.ship({ order: order.id }, { tx });
});
```

With [Drizzle](https://orm.drizzle.team), the store is `drizzle({ db })` from `/drizzle`:

<!-- examples/guide/src/clients.test.ts -->

```ts
await db.transaction(async (tx) => {
  await tx.insert(orders).values(order);
  await jobs.ship({ order: order.id }, { tx });
});
```

With [Prisma](https://www.prisma.io/docs/orm), 6.19 or 7, the store is `prisma({ db })` from `/prisma`:

<!-- examples/prisma/src/shop.test.ts -->

```ts
await db.$transaction(async (tx) => {
  await tx.order.create({ data: order });
  await jobs.ship({ order: order.id }, { tx });
});
```

[PGlite](https://pglite.dev) has `pglite({ db })` from `/pglite`, with the `tx` of `db.transaction`. For any other, write [two functions](another-client.md).

## A table of a library

A library can keep a table of its own beside `jobs`, over each of these clients. It takes your store, which is a `PostgresStore`, and asks through its `query`. With the transaction of somebody else, its rows are saved together with theirs, or not at all:

<!-- examples/guide/src/clients.test.ts -->

```ts
const createStock = <Transaction>(store: PostgresStore<Transaction>) => ({
  take: async (item: string, { tx }: { tx: Transaction }) => {
    const taken = await store.query(
      "update stock set count = count - 1 where item = $1 and count > 0 returning count",
      [item],
      tx,
    );

    return taken.length > 0;
  },
});
```

`finish((tx) => stock.take("lamp", { tx }))` takes one lamp for a job, however often it is tried. `null` in the place of `tx` asks beside every transaction, and `store.transaction` begins one. Three rules make every client answer in the same way:

- **Ask only for texts, numbers and booleans, and cast the rest.** A date is `created::text`. `count(*)`, `sum` and every `bigint` or `numeric` need `::int`, `::float8` or `::text`: without it, `count(*)` is the text `"2"` with `pg`, the number `2` with PGlite and `2n` with Prisma 7.
- **Ask one question per call.** With several statements in one text, each client does something else.
- **Mind `$1` with Drizzle.** It counts a `$1` inside of quotes, too, when there is a value for it, and PostgreSQL refuses the question. So give such a text as a value. It also gives each `$1` a number of its own. So the same `$1` in `select` and in `group by` fails, and `group by 1` works.

## A connection that breaks

When PostgreSQL starts again, all connections break. `pg` tells it to whoever has the connection, and else to the pool. When nobody listens there, Node ends the process. With `pg({ pool })` Relay listens itself, also on the connections that you take from this pool. Below Kysely and Drizzle it cannot, so listen on both:

<!-- examples/guide/src/clients.test.ts -->

```ts
pool.on("error", report);
pool.on("connect", (client) => client.on("error", report));
```

Prisma 6 never gives a connection back that broke in a transaction. When that has happened to all connections of its pool, 10 if you do not say, it answers nothing any more. Prisma 7 gives it back. So take that one, or start your process again after PostgreSQL.

## Good to know

- **Wait for each order.** `finish` and `store.transaction` refuse a question that comes after their end, with every client of Relay. `pg`, PGlite and Kysely send a question also when you forget the `await`. When such a one comes too late, Node ends the process. Drizzle over `pg` has two cases left where it still sends a query that it built before the end: on a single client in the place of a pool, and with an object of your own in the place of its `db`. In a transaction that you begin yourself, `pg` and Drizzle over it refuse nothing. There, an order that you did not wait for goes on after the end. It is written outside of your transaction, or in that of somebody else. So do not put an order beside something that can fail in one `Promise.all`.
- **An error that you catch.** After a question that failed, PostgreSQL saves nothing more of a transaction. When `save` in `finish` catches such an error, `finish` throws, and the job is tried again.
- **A `rollback` that you call.** With postgres.js 4, PGlite and Drizzle a transaction has one. `finish` throws then, because the job would be done without its rows, and the job is tried again. In a savepoint it takes back only that part. When you send `rollback` as SQL, `finish` does not hear of it. The job is tried again all the same, and `onError` is told. But what you write after it is in no transaction, so it is there twice in the end.
- **Read a stream of `pg` to its end, or destroy it.** While it is open, `pg` sends no `commit`, and `finish` does not end.
- **The `tx` of `pg` is a transaction already.** `drizzle({ client: tx })` may ask in it. Its own `transaction` sends a `commit`, and then your rows are saved although your work fails later. `tx.release()` throws, and nothing is saved.
- **Wait for each savepoint, too.** With postgres.js, Bun and Drizzle, `finish` throws when its `save` is over and a savepoint that it opened is still at work.
- **The 5 seconds of Prisma.** It ends a transaction that takes longer, and one that finds no free connection for 2 seconds does not begin. A `finish` that this happens to is tried again. `new PrismaClient({ transactionOptions: { timeout, maxWait } })` gives them more, in milliseconds.
- **The isolation level.** Relay expects `read committed`, which PostgreSQL has by default. When the default of your database or role is a higher one, questions that meet end with the error `could not serialize access`. A transaction of your own may have a higher level: an order in it can end with that error, and you try the transaction again as always. [`relay doctor`](commands.md) looks at that default, but not at the `isolationLevel` in the `transactionOptions` of Prisma. If you have one there, give Relay a client of its own without it: `prisma({ db: another })`. Orders in the transactions of the first one work as before.

## Your migrations

`schema` is the SQL of the table, and it goes into a migration of yours. **Some tools drop every table that they do not know, with all jobs in it.** So look at the next migration that they write.

With Prisma, `prisma migrate dev --create-only` makes an empty migration for it. Then name the table in `prisma.config.ts`, or the next migration drops it:

<!-- examples/prisma/prisma.config.ts -->

```ts
experimental: { externalTables: true },
tables: { external: ["public.jobs"] },
```

With Drizzle, `drizzle-kit generate --custom` makes an empty one. `generate` and `migrate` leave the table alone. `drizzle-kit push` compares your schema with the whole database and drops it, without a question when it is empty. `tablesFilter` does not help, because it goes for the sequence then. So do not use `push` on this database.

**When a later version changes the table**, the [changelog](../CHANGELOG.md) has the SQL for another migration of yours. Run it first and deploy then: the version that still runs works with the new table, too. `schema` is for a new one. Run again, it adds an index that is missing, but no column. [`relay doctor`](commands.md#what-is-wrong) says when one of them is missing.

## Rights

The role of your app needs `select`, `insert`, `update` and `delete` on the table `jobs`, and `usage` on its sequence `jobs_id_seq`. The table is found by the `search_path`, so a transaction that sets another one does not find it.

## What it costs

`pnpm test:load` in the repository fills the table with a million waiting jobs, and asks what a worker asks. On 4 cores, with PostgreSQL 16 on the same machine that did not wait for the disk:

| Median, in milliseconds              | 1,000 waiting | 1,000,000 waiting |
| ------------------------------------ | ------------- | ----------------- |
| order one job                        | 0.9           | 0.6               |
| ask what is due                      | 0.4           | 0.2               |
| take 10 jobs                         | 4.0           | 3.3               |
| take 10 jobs, from 40,000 lanes      | 3.9           | 4.7               |
| take 10 jobs, nearly all in one lane | 3.0           | 4.4               |

Four workers in one process then did 2,500 jobs a second, each of which wrote a row with `finish`. Your numbers will differ. What should not differ is the distance between the two columns.

- A worker with nothing to do asks one question every 200 milliseconds, whatever the number of kinds of jobs, and one more for the time when it has schedules or old names. Once a minute it plans its schedules again, and looks for jobs under old names.
- **A transaction that stays open makes every job slower.** It can be a long report, a backup, or one that somebody forgot. PostgreSQL has to keep all rows of before for it, and each look for work reads past them. With 200,000 jobs done since it began, a take of 10 jobs needs 70 milliseconds instead of 2. When it ends, the next take clears most of that away. [`relay doctor`](commands.md#what-is-wrong) says which one it is, and `idle_in_transaction_session_timeout` of PostgreSQL ends those that were forgotten.
- To give 300,000 jobs a new name takes 6 seconds, a thousand at a time, and nobody waits longer than for one such step.
- Each `finish` holds a connection while it saves. With a pool smaller than `atOnce` they wait for each other, and with Prisma not for longer than `maxWait`.

## Versions

PostgreSQL 15 is the oldest, and 19 the newest that is tested.

The oldest clients that are tested are postgres.js 3.4.2, pg 8.11.0, PGlite 0.3.0, Kysely 0.28.11, Drizzle 0.44.0 and Prisma 6.19.3. For Bun it is 1.5. Do not use an older postgres.js: when its connection breaks in the middle of a transaction, it saves only the second half.

A `save` that was given up at its `timeout` may still run for a while. It gets an error as soon as it asks its transaction something, or ends a savepoint of it, so nothing of it is saved. There is one gap, with postgres.js 3, and with Drizzle over it or over an older PGlite: a query that was built before the end and is awaited after it still writes. When it fails, the transaction that has its connection by then fails too. Await a query where you build it, or use the newest client.

Behind PgBouncer it works too, also when each transaction gets another connection (`pool_mode = transaction`). Relay's own questions name no prepared statements. Those of your app may: with postgres.js and `max_prepared_statements = 0`, give the client `prepare: false`. Prisma 6 with its own engine names them for the questions of Relay, too. With that setting its address needs `?pgbouncer=true`.
