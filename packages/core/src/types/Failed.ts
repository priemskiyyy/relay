/**
 * A job that failed for good, and is kept until somebody replays or dismisses it.
 *
 * @example
 * ```ts
 * const [failed]: Failed[] = await jobs.billing.sendInvoice.failed();
 * ```
 */
export type Failed = {
  id: string;
  /** What makes it `unique`, or `null` when nothing does any more. */
  key: string | null;
  /** As it was stored. It can be the reason of the failure, so nothing says that it still fits the schema. */
  input: unknown;
  attempt: number;
  reason: string;
  /** When it failed. */
  at: Date;
};
