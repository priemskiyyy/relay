import type { Order } from "src/types/Order";
import type { StoredJob } from "src/types/StoredJob";

/** One version of a job. A change makes a new one. */
export type MemoryRow = StoredJob & {
  until: Order["until"];
  runs: { at: number };
  leased: { until: number };
};
