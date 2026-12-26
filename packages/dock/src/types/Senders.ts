import type { Sender } from "src/types/Sender";

/**
 * Everybody who sends you something, by the name that your handlers and calls use.
 *
 * @example
 * ```ts
 * const senders: Senders = { stripe: stripe({ secrets, events }) };
 * ```
 */
export type Senders = { [name: string]: Sender };
