import type { Ordered } from "@priemskiyyy/relay";

/**
 * One door for each sender, and `again`.
 *
 * @example
 * ```ts
 * app.post("/webhooks/stripe", ({ req }) => jobs.webhooks.stripe(req.raw));
 * ```
 */
export type DockCalls<P> = {
  /** Give it the request, and answer with what it gives back. */
  [Name in keyof P]: (request: Request) => Promise<Response>;
} & {
  /** Looks at everybody again now, as the clock does it once a day. With `since` it also asks for lost events from then on, for example after a long outage. That goes back as far as `keep`, because Dock has to know what was done. */
  again: (options?: { since?: Date }) => Promise<Ordered[]>;
};
