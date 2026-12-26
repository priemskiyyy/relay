import type { Count } from "src/types/internal/Count";

const NOTHING: Count = {
  waiting: 0,
  due: 0,
  late: 0,
  running: 0,
  ended: 0,
  failed: 0,
  old: 0,
};

/** One count for all of these, for example for a job and its names of before. */
export const addCounts = (counts: Count[]) =>
  counts.reduce(
    (sum, count) => ({
      waiting: sum.waiting + count.waiting,
      due: sum.due + count.due,
      late: Math.max(sum.late, count.late),
      running: sum.running + count.running,
      ended: sum.ended + count.ended,
      failed: sum.failed + count.failed,
      old: sum.old + count.old,
    }),
    NOTHING,
  );
