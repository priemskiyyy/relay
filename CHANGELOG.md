# Changelog

## @priemskiyyy/relay-postgres 0.1.1 - Unreleased

- Every store is a `PostgresStore` now. Its `query` asks your database in the transaction that it is given, or beside every one with `null`, so a library can keep [a table of its own](docs/postgres.md#a-table-of-a-library) over every client that Relay knows.
- A transaction of another client is refused in words, and not with `client.query is not a function`.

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
