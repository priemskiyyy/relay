import type { Duration } from "src/types/Duration";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { RelayStore } from "src/types/RelayStore";

/**
 * A store for tests. Its time stands still until you move it.
 *
 * @example
 * ```ts
 * const store: MemoryStore = memory();
 *
 * store.advance("1h");
 * ```
 */
export type MemoryStore = RelayStore<MemoryTransaction> & {
  advance: (time: Duration) => void;
  /** Moves the time from one moment at which something is due to the next, and does `run` at each, so that what happens in an hour happens in its order. */
  advanceTo: (time: Duration, run: () => Promise<unknown>) => Promise<void>;
};
