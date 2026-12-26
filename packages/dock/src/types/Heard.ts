/**
 * One event, as its sender told it.
 *
 * @example
 * ```ts
 * const heard: Heard = { id: "evt_1", type: "invoice.paid", at: null, data: { total: 20 } };
 * ```
 */
export type Heard = {
  /** Theirs, and the same when they send it again. `null` when what they sign has none: then the event is known by what it says. */
  id: string | null;
  type: string;
  /** When it happened there, if they say so. Never sort by it: events come in any order, and Stripe counts in seconds. */
  at: Date | null;
  data: unknown;
  /** What stands around the data, as they wrote it, like the account of Stripe Connect. Missing when all that they ever say is in the data, and `undefined` when only this event has nothing there. It is stored only for an app that asks for it. */
  envelope?: unknown;
};
