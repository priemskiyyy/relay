import type { StandardSchema } from "@priemskiyyy/relay";
import type { KnownEvents } from "src/types/internal/KnownEvents";
import type { KnownFollows } from "src/types/internal/KnownFollows";

/**
 * What you give to a sender.
 *
 * @example
 * ```ts
 * stripe({ secrets: [env.STRIPE_WEBHOOK_SECRET], events: { "invoice.paid": Invoice } });
 * ```
 */
export type SenderSetup<
  E,
  F,
  Name extends string,
  News extends string = never,
  V = StandardSchema,
> = {
  /** The new one first. An old one counts until you take it out. */
  secrets: string[];
  /** Each of these is done once. Take what cannot be asked for later. */
  events?: E & KnownEvents<NoInfer<E>, Name | NoInfer<News>>;
  /** Each of these is looked at, whatever they say about it. Take whatever you keep a copy of. */
  follow?: F & KnownFollows<NoInfer<F>, Name | NoInfer<News>>;
  /** What you need of all that stands around an event, like the `account` of Stripe Connect or the `team_id` of Slack. Your handlers find it in `event.envelope`. Without it, nothing of that is stored. */
  envelope?: V;
  /** Events that are newer than this package. */
  names?: News[];
};
