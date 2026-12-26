import type { Ending } from "src/types/Ending";
import type { Order } from "src/types/Order";
import type { StoredJob } from "src/types/StoredJob";
import type { Taken } from "src/types/Taken";

/**
 * Where jobs wait. `Transaction` is what `tx` takes. A store keeps rows and time, and decides nothing: `testRelayStore` says whether yours is one.
 *
 * @example
 * ```ts
 * const store: RelayStore<MemoryTransaction> = memory();
 * ```
 */
export type RelayStore<Transaction> = {
  transaction: <Value>(
    run: (transaction: Transaction) => Promise<Value>,
  ) => Promise<Value>;
  /** The time of the store in milliseconds, so that a machine with a wrong clock does no harm. */
  now: () => Promise<number>;
  /** From 0 up to 1, and `Math.random` without it. It spreads the tries of jobs that failed together. In memory it is 0, so that a test knows when a try comes back. */
  chance?: () => number;
  /** For each order, whether it is new. A key that comes twice is one order, and the first one is it. */
  add: (orders: Order[], transaction: Transaction | null) => Promise<boolean[]>;
  /** Takes away a job that waits, under any of these names. */
  cancel: (
    which: { tasks: string[]; key: string },
    transaction: Transaction | null,
  ) => Promise<boolean>;
  /** Exactly one run is planned, and this is it. A run that was taken before is no plan any more, but work. */
  plan: (run: { task: string; at: number }) => Promise<void>;
  /** Gives jobs their new name. One that waits, although the new name has the same key, is the same order and goes away. */
  rename: (names: { from: string; to: string }) => Promise<number>;
  waiting: () => Promise<{ task: string; count: number }[]>;
  /** Removes what was done before this time, and no longer tells a duplicate. */
  forget: (which: { before: number }) => Promise<number>;
  /** Which of these have something to do now. One question for all, so that many kinds of jobs cost nothing while nothing waits. */
  due: (tasks: string[]) => Promise<string[]>;
  /** Up to `limit` jobs that are due, each held for `lease` milliseconds. One whose lease ran out in its try number `most` is stopped, and its id is in `stopped`: nobody else knows that it is over. */
  take: (asked: {
    task: string;
    limit: number;
    lease: number;
    most: number;
    perLane: number | null;
  }) => Promise<{ taken: Taken[]; stopped: string[] }>;
  /** Whether it was still this turn. If not, nothing has changed. */
  end: (
    taken: Taken,
    ending: Ending,
    transaction: Transaction | null,
  ) => Promise<boolean>;
  /** Lets these start again if they are stopped, or without ids all that are, and says how many. */
  replay: (which: { task: string; ids: string[] | null }) => Promise<number>;
  /** These are done as they are if they are stopped, or without ids all that are. The reason, the key and the time of the end stay. */
  dismiss: (which: { task: string; ids: string[] | null }) => Promise<number>;
  /** The first hundred, the oldest first. */
  list: (which: {
    task: string;
    state: StoredJob["state"];
  }) => Promise<StoredJob[]>;
  /** For the commands of `@priemskiyyy/relay-cli`, which ask PostgreSQL what no worker asks. */
  "~ask"?: (
    text: string,
    values: (string | number | null)[],
  ) => Promise<{ [column: string]: unknown }[]>;
};
