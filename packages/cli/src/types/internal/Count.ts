/** What the table holds under one name. `late` is how long the oldest job that is due waits, in milliseconds, and `ended` is how many were over in the last minute. */
export type Count = {
  waiting: number;
  due: number;
  late: number;
  running: number;
  ended: number;
  failed: number;
  old: number;
};
