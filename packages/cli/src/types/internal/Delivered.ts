/** What became of one event that was sent. `status` is `null` when nobody answered, and `reason` says why. */
export type Delivered = {
  status: number | null;
  answer: string | null;
  reason: string | null;
  /** How long the answer took, in milliseconds. */
  took: number;
};
