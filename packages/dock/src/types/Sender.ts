import type { StandardSchema } from "@priemskiyyy/relay";
import type { Events } from "src/types/Events";
import type { Follows } from "src/types/Follows";
import type { SenderSpec } from "src/types/SenderSpec";

/**
 * A sender with your secrets, and what you want to hear from it.
 *
 * @example
 * ```ts
 * const billing: Sender = stripe({ secrets: [env.STRIPE_WEBHOOK_SECRET], events, follow });
 * ```
 */
export type Sender<
  E extends Events = Events,
  F extends Follows = Follows,
  IsListed extends boolean = boolean,
  V extends StandardSchema | null = StandardSchema | null,
> = {
  spec: SenderSpec<IsListed>;
  secrets: string[];
  events: E;
  follow: F;
  /** Reads what stands around an event. `null` when the app does not ask for it. */
  envelope: V;
};
