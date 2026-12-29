# @priemskiyyy/relay-postgres

The PostgreSQL store of [Relay](https://github.com/priemskiyyy/relay). Jobs wait in one table, `jobs`, in the database of your app.

No runtime dependencies, ESM only. PostgreSQL 15 or newer.

## The table

`schema` is its SQL. Run it once, as a migration of yours.

<!-- examples/guide/src/greet.test.ts -->

```ts
await sql.unsafe(schema);
```

Prisma and `drizzle-kit push` drop a table that they do not know. [What to do about it](https://github.com/priemskiyyy/relay/blob/main/docs/postgres.md).

## Your client

| Client                                              | Store                             | `tx` is                        |
| --------------------------------------------------- | --------------------------------- | ------------------------------ |
| [postgres.js](https://github.com/porsager/postgres) | `postgres({ sql })`               | the `sql` of `sql.begin`       |
| [Bun](https://bun.sh/docs/api/sql)                  | `postgres({ sql })`               | the `tx` of `sql.begin`        |
| [pg](https://node-postgres.com)                     | `pg({ pool })` from `/pg`         | a client that has begun        |
| [Kysely](https://kysely.dev)                        | `kysely({ db })` from `/kysely`   | the `tx` of `db.transaction()` |
| [Drizzle](https://orm.drizzle.team)                 | `drizzle({ db })` from `/drizzle` | the `tx` of `db.transaction`   |
| [Prisma](https://www.prisma.io/docs/orm)            | `prisma({ db })` from `/prisma`   | the `tx` of `db.$transaction`  |
| [PGlite](https://pglite.dev)                        | `pglite({ db })` from `/pglite`   | the `tx` of `db.transaction`   |
| any other                                           | `postgres({ driver })`            | what you say                   |

A transaction is always the one of your own client, so your rows and your jobs are written together. This is how it looks with `pg`:

<!-- examples/guide/src/clients.test.ts -->

```ts
await client.query("begin");
await client.query("insert into orders (id) values ($1)", [order.id]);
await jobs.ship({ order: order.id }, { tx: client });
await client.query("commit");
```

[Each client, and what a million jobs cost](https://github.com/priemskiyyy/relay/blob/main/docs/postgres.md). For another one, a `Driver` is [two functions](https://github.com/priemskiyyy/relay/blob/main/docs/another-client.md).

A library can keep [a table of its own](https://github.com/priemskiyyy/relay/blob/main/docs/postgres.md#a-table-of-a-library) beside `jobs`, over each of these clients: every store is a `PostgresStore`, with a `query` that takes the transaction.

## License

MIT
