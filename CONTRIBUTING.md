# Contributing

Use a Node version of `engines` in `package.json` and the pnpm version named there. Run `pnpm install --frozen-lockfile`, then `pnpm check` before you hand in a change, and read its output.

## Layout

- `packages/core`: `job`, `every`, `Relay` and the worker. It imports nothing. `src/types/` has the public types, `src/types/internal/` the ones that no user sees, `src/utils/` the functions, `src/testing/` what `@priemskiyyy/relay/testing` ships.
- `packages/core/src/testing/suites/`: the laws that every store keeps. A new store passes them before anything else is said about it.
- `packages/core/src/testing/simulation/`: what `simulate` and `attack` are made of.
- `packages/postgres`: the store in PostgreSQL, and a driver for each client.
- `packages/effect`: calls and handlers of the core as effects. It decides nothing about jobs.
- `packages/cli`: the command `relay`. It asks PostgreSQL through `~ask` of the store.
- `examples/shop`: a small app that uses all of Relay, and takes Dock from npm, tested in a world of fakes and with a real PostgreSQL.
- `examples/prisma`: an app with Prisma, over whose client all laws of a store run. Prisma generated that client, and `node proofs/prisma.mjs --update` writes it again.
- `docs/`, and the READMEs: every sample stands word for word in a file of `examples` that a test runs. `examples/guide` has what the shop does not need.
- `*.contracts.ts`: mistakes that must not compile. They never run.

Webhooks are in [the repository of Dock](https://github.com/priemskiyyy/dock). Dock is a part, and `part` is all that Relay knows about it. A change of `part` or of the types around it has to be tried with Dock, too.

Dock 0.1.0 on npm links to six files that were here, such as `docs/webhooks.md`. At each of these places one sentence says where the file is now. They may go when nobody uses that version any more.

## Checks

| Command                              | What it proves                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| `pnpm lint:typescript`               | types on TypeScript 6 and 7, also without `exactOptionalPropertyTypes`                      |
| `pnpm lint:eslint`, `pnpm test:lint` | the style, and that each rule still notices what it is there for                            |
| `pnpm test:unit`                     | behaviour                                                                                   |
| `pnpm test:contracts`                | each mistake is refused for the reason on record. `--update` writes the messages down again |
| `pnpm test:any`                      | nothing that TypeScript inferred is `any`                                                   |
| `pnpm test:docs`                     | every sample of the docs stands in a file that a test runs, and no link is dead             |
| `pnpm test:package`                  | the packed package installs, compiles and runs in an empty app                              |
| `pnpm lint:words`                    | no em dashes, no emojis, no generated-by lines                                              |

These take longer or need more, so they are not part of `pnpm check`. CI runs them too:

| Command             | What it proves                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm test:bugs`    | each bug that somebody plants is noticed by a test that fails                                                                                    |
| `pnpm test:model`   | the lease, the turn and `finish` in TLA+, over every order of events. It needs Java                                                              |
| `pnpm test:bun`     | the laws with the client of Bun, and the command `relay`                                                                                         |
| `pnpm test:bouncer` | the laws behind a PgBouncer that gives each transaction another connection. It needs `pgbouncer`                                                 |
| `pnpm test:prisma`  | the client of `examples/prisma` is what Prisma generates, and its next migration leaves the table of Relay alone. It downloads Prisma            |
| `pnpm test:oldest`  | the types, the laws and the examples with the oldest clients that the packages take. It downloads them                                           |
| `pnpm test:load`    | with a million waiting jobs, what a worker and an app ask takes no longer than with a thousand. It uses a database of its own, `relay_test_load` |

## Code

ESLint enforces what it can. The rest:

- **Overload pairs** keep an assertion away where code forgets a type relation that the caller has: `createCalls` and `listWork` (a walk over a tree forgets which job is which), `job` (whether somebody wrote `unique`) and `every` (only a day has a time). Each has one line that says which relation it restores.
- **Errors**: misuse throws a `RelayError` with a `code`. A job that fails throws nothing, it is tried again and kept.
- **Unions** are closed with `assertUnreachable`, or with a table that `satisfies` a type with every variant.
- **Times** are milliseconds inside, and texts like `"10m"` where somebody writes them.
- **Comments** say why. Public exports have a JSDoc with an example.
- **Prose**: short sentences, no em dashes, no emojis, no generated-by footers or attribution trailers, also in commit messages.

A new test is watched failing once. When the code came first, break it on purpose and see the test go red.
