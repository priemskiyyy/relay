# Changelog

Dock has [a repository of its own](https://github.com/priemskiyyy/dock) now, and [its changelog](https://github.com/priemskiyyy/dock/blob/main/CHANGELOG.md) goes on there.

## @priemskiyyy/relay-postgres 0.1.1 - 2026-12-30

- Every store is a `PostgresStore` now. Its `query` asks your database in the transaction that it is given, or beside every one with `null`, so a library can keep [a table of its own](docs/postgres.md#a-table-of-a-library) over every client that Relay knows.
- A transaction of another client is refused in words, and not with `client.query is not a function`.
- With `pg`, a question that comes after its `finish` or `store.transaction` is refused, as with every other client. In 0.1.0 a write that nobody waited for went on after a transaction that was saved: outside of every transaction, or in that of somebody else, and it was gone when that one failed. Nobody heard of it. Now its promise, its callback or its stream gets the error.
- Drizzle over a pool of `pg` refuses a query that was built in a transaction and is awaited after its end. When the transaction was saved, it was still written, outside of every transaction or in that of somebody else.
- A question that is sent too late is an error with every client, also when nobody waits for it. With PGlite, and with `execute()` of postgres.js and Drizzle, it was refused without a word. Node ends a process when nobody catches the error of a promise, so wait for every question.
- `store.transaction` failed when its work gave back `tx` itself, with postgres.js, PGlite and Drizzle, although all was saved.
- With `pg`, `tx.release()` throws inside of a transaction. It gave the connection to somebody else in the middle of it.
- A `driver` of your own may be a class.

## @priemskiyyy/relay 0.1.1 - 2026-12-30

- Times and durations are read by [Noon](https://github.com/priemskiyyy/noon). It is bundled, so there is still nothing else to install.
- When the clocks go forward and skip the time of an `every`, its run comes right after they did. `every("day", { at: "02:30", zone: "Europe/Berlin" })` runs at 03:00 in that night, and not at 03:30. While machines with 0.1.0 are there in such a night too, both may be done. When 0.1.1 takes over between the two, so from 03:00 to 03:30, the run of that night is lost. All other runs come when they did before.
- A part of a millisecond is rounded: `"2.01s"` is 2010 milliseconds, and not 2009.9999999999998. An `every` with such a period, like `"1.1h"`, does its runs twice while machines with 0.1.0 are there too. Whole numbers and halves are the same in both versions.

## @priemskiyyy/relay-cli 0.2.0 - 2026-12-30

- `relay hooks` is gone. It is the command `dock` now, in the package `@priemskiyyy/dock-cli`. To change over, install that and write `dock` instead of `relay hooks`: `relay hooks send` is `dock send`, and the same with `storm`, `learn`, `check` and `again`. The options, the answers and the `relay.config.ts` stay as they are. Whoever still types `relay hooks` is told so.
- `relay why`, `replay`, `dismiss` and `doctor` find webhooks as before, because they are jobs. When `why` finds nothing in a part, it no longer says how the keys of Dock look. It points to the docs of the part.

## @priemskiyyy/relay 0.1.0 - 2026-12-28

- First release.

## @priemskiyyy/relay-postgres 0.1.0 - 2026-12-28

- First release.

## @priemskiyyy/relay-effect 0.1.0 - 2026-12-28

- First release.

## @priemskiyyy/dock 0.1.0 - 2026-12-28

- First release.

## @priemskiyyy/relay-cli 0.1.0 - 2026-12-28

- First release.
