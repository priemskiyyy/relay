/**
 * What a test sends to a part, for example a webhook.
 *
 * @example
 * ```ts
 * const sent: SentEvent = {
 *   to: "stripe",
 *   type: "invoice.paid",
 *   data: { total: 20 },
 *   event: { id: "evt_1", at: new Date() },
 * };
 * ```
 */
export type SentEvent = {
  to: string;
  type: string;
  data: unknown;
  /** Its id, its time, and whatever else a test says about it. */
  event: { id: string; at: Date; [more: string]: unknown };
};
