# Another client

A client that has no function here needs two: one that asks a question, and one that does something in a transaction. This is the one for `pg`, written by hand:

<!-- examples/guide/src/driver.test.ts -->

```ts
const driver: Driver<PoolClient> = {
  query: async (text, values, tx) => {
    const { rows } = await (tx ?? pool).query<{ [column: string]: unknown }>(
      text,
      values,
    );

    return rows;
  },
  transaction: async (run) => {
    const client = await pool.connect();

    try {
      await client.query("begin");

      const answer = await run(client);
      const { command } = await client.query("commit");

      // After an error that somebody caught, PostgreSQL takes everything back, and does not complain.
      if (command === "ROLLBACK") {
        throw new Error("Nothing was saved.");
      }

      client.release();

      return answer;
    } catch (error) {
      // Closes the connection. In the pool, a `finish` that took too long could still write on it.
      client.release(true);

      throw error;
    }
  },
};
```

Relay asks only for texts, numbers and booleans, so it does not matter how your client reads dates or big numbers. `transaction` has to throw when nothing was saved, and nobody may write on its connection after that. The one above keeps to this only after an error. After a success the connection goes back to the pool, and a question that nobody waited for still writes on it, so wait for every one. `pg({ pool })` of Relay refuses it. `transaction` should do `run` once. A client that tries it again on its own does what is in your `finish` twice, and with Effect that is an error.

## Whether it works

`testRelayStore` has everything that a store has to keep: 73 laws, and 20 random histories that are compared with the store in memory. Give it the `test` of your test runner.

<!-- examples/guide/src/driver.test.ts -->

```ts
testRelayStore({
  test,
  create: async () => {
    await pool.query("truncate jobs, written restart identity");
    await pool.query("update passed set time = '0'");

    return {
      store: postgres({ driver }),
      pass: async (time) => {
        await pool.query("update passed set time = time + $1::interval", [
          time,
        ]);
      },
      write: async (tx, text) => {
        await tx.query("insert into written (text) values ($1)", [text]);
      },
      written: async () => {
        const { rows } = await pool.query<{ text: string }>(
          "select text from written order by id",
        );

        return rows.map(({ text }) => text);
      },
    };
  },
});
```

Raise the time limit of your test runner to 30 seconds. A law takes a second or two, and more on a busy machine. One that runs into the limit goes on beside the next one, and that one fails too. So look at the first that fails: `--bail=1` of Vitest stops there.

`pass` lets time pass. PostgreSQL finds this `now()` before its own when `clock` stands first in the `search_path`. `alter database shop_test set search_path = clock, public, pg_catalog` does that for every new connection, also behind PgBouncer:

<!-- examples/guide/src/testing/clock.fixture.ts -->

```sql
create schema clock;
create table clock.passed (time interval not null);
insert into clock.passed values ('0');
create function clock.now() returns timestamptz language sql stable
  as 'select pg_catalog.now() + (select time from clock.passed)';
create table written (id serial primary key, text text not null);
```

A client with only one connection, such as PGlite, says `hasOneConnection: true`. Then the laws about what happens beside an open transaction are left out.
