/** One row of the table, as `why` explains it. The times are in milliseconds from now, and behind us they are negative. */
export type FoundJob = {
  id: string;
  /** The name that is stored, which may be one of before. */
  task: string;
  key: string | null;
  lane: string;
  attempt: number;
  /** Why the last try failed. One that is done and has one was dismissed. */
  reason: string | null;
} & (
  | { state: "WAITING"; starts: number }
  | { state: "RUNNING"; ends: number }
  | { state: "DONE"; ended: number }
  | { state: "STOPPED"; ended: number }
);
