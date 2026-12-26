# Models

`Lease.tla` is one job and three slots in which a handler works on it. It says who may end the job, and how often its rows are saved. A slot is one run of a handler: two of them are two workers, or one worker whose first handler goes on after its timeout.

`pnpm test:model` runs every config below, and fails when one does not end as the table says. It needs Java 11 or newer. It downloads the TLA+ tools v1.7.4 once into `.artifacts/tla`, and refuses a file whose SHA-256 is not the pinned one.

## What is in it

A lease can run out at any moment, so every timeout, every pause of a process and every slow handler is in it. A handler can finish, finish twice, fail after it finished, say `later`, go on after its worker gave the job up, or be gone, also in the middle of the transaction of `finish`. A job can be taken by a worker that never hears about it. A person can replay a job while an old handler still works.

Four rules, each of them a constant, so that a config can turn one off:

- **CheckTurn.** Only the last turn ends the job: `turn = $2` in `endJob`.
- **CheckState.** Only a job that runs can end: `state = 'RUNNING'` in `endJob`.
- **RowLock.** Whoever changes the row holds it until they commit. PostgreSQL does that, and `freeLost` and `leaseJobs` pass a held row with `skip locked`.
- **OneCommit.** The rows and the end are one transaction. That is `finish`, and a handler that saves without it does not have this rule.

The invariants:

- `Once`: what `finish` saves is saved once.
- `Together`: the rows are there exactly when the job is done.
- `NotRobbed`: while a lease is good, nobody else ends the job.
- `NotGivenUp`: a job is not given up before its last try.

`Ends` says that every job is done or given up in the end, whoever dies.

## The configs

| Config                     | Ends                                 | Measured                |
| -------------------------- | ------------------------------------ | ----------------------- |
| `Lease.cfg`                | every invariant and `Ends` hold      | 42,579 distinct states  |
| `SavedOnceWithoutTurn.cfg` | without the turn, `Once` still holds | 159,240 distinct states |
| `WithoutTurn.cfg`          | `NotRobbed` breaks                   | 5 steps                 |
| `WithoutState.cfg`         | `Once` breaks                        | 6 steps                 |
| `WithoutLock.cfg`          | `Once` breaks                        | 9 steps                 |
| `WithoutOneCommit.cfg`     | `Once` breaks                        | 8 steps                 |

The second row says what the turn is for. Rows are saved once because a job that is done cannot end again. The turn protects the worker that has the job now: without it, a late handler that fails puts the job back while somebody works on it.

## Limits

One job, three slots, three tries, two `later` and two replays. Keys, lanes and schedules are not in it: the laws of `testRelayStore` and the random histories are for those. A lease has no length here, so the model does not say that a worker is told in time that it took too long.
