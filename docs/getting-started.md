# Getting started

Relay needs Node 22.18 or newer, PostgreSQL 15 or newer, and a schema library with [Standard Schema](https://standardschema.dev), such as Zod from 3.24 on.

```sh
npm install @priemskiyyy/relay @priemskiyyy/relay-postgres
```

The packages are ES modules, and an app in CommonJS can use them too: write `"module": "nodenext"` into its `tsconfig.json`, with TypeScript 5.8 or newer. To test such an app, Jest needs Node 24.9 or newer and `NODE_OPTIONS=--experimental-vm-modules`.

What the samples of this page import, besides `z` of Zod:

<!-- examples/guide/src/greet.test.ts -->

```ts
import { job, Relay } from "@priemskiyyy/relay";
import { postgres, schema } from "@priemskiyyy/relay-postgres";
import connect from "postgres";
```

## The table

Jobs wait in one table, `jobs`. `schema` is its SQL. Run it once, as a migration of yours. `sql` is the client of your app, here [postgres.js](https://github.com/porsager/postgres). [Others](postgres.md#your-client) work the same way.

<!-- examples/guide/src/greet.test.ts -->

```ts
await sql.unsafe(schema);
```

## A job

A job says what an order has to look like. A `Relay` puts jobs and a store together.

<!-- examples/guide/src/greet.test.ts -->

```ts
const relay = new Relay({
  store: postgres({ sql }),
  jobs: {
    welcome: job({ input: z.object({ email: z.string() }) }),
  },
});

const { jobs } = relay;
```

## An order

`tx` is your own transaction. The order is part of it, so it exists exactly when your rows do.

<!-- examples/guide/src/greet.test.ts -->

```ts
await sql.begin(async (tx) => {
  await tx`insert into orders (id) values ('o1')`;
  await jobs.welcome({ email: "ada@shop.test" }, { tx });
});
```

To order in no transaction, write `{ tx: "none" }`. You cannot forget it: without `tx` it does not compile.

## A worker

A worker has one handler for each job, in the same tree. A job without a handler does not compile.

<!-- examples/guide/src/greet.test.ts -->

```ts
const worker = relay.worker({
  welcome: async ({ email }, { job: { id } }) => {
    await mail.send({ to: email, key: id });
  },
});

worker.start();
```

It looks for work every 200 milliseconds. Start as many workers as you like, on as many machines. They do not need to know each other.

**A job may run twice**, for example when a machine loses its power after the email went out. `id` is the same in both tries, so a mail service that knows keys sends it once. For rows of your own there is [`finish`](work.md#finish).

Next: [more about jobs](jobs.md).
