/**
 * An event as a test wants it sent.
 *
 * @example
 * ```ts
 * const draft: Draft = { id: "evt_1", type: "invoice.paid", at: new Date(), data: { total: 20 } };
 * ```
 */
export type Draft = {
  id: string;
  type: string;
  at: Date;
  /** When it leaves, in milliseconds: an old event may be sent today. Who signs a time in the body signs this one. */
  now?: number;
  data: unknown;
  /** What should stand around the data, when that matters. */
  envelope?: unknown;
};
