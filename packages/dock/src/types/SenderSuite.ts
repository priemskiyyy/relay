import type { Sender } from "src/types/Sender";

/**
 * What `testSender` needs to know about a sender.
 *
 * @example
 * ```ts
 * const suite: SenderSuite = {
 *   test,
 *   create: (secrets) => acme({ secrets }),
 *   secrets: ["one-long-secret", "two-long-secret"],
 *   event: { type: "order.paid", data: { total: 5 } },
 * };
 * ```
 */
export type SenderSuite = {
  /** That of your test runner. */
  test: (name: string, run: () => Promise<void>) => void;
  /** Makes the sender with these secrets. */
  create: (secrets: string[]) => Sender;
  /** Two secrets, as this sender gives them. */
  secrets: [string, string];
  /** One event that it might send. */
  event: {
    type: string;
    data: { [field: string]: unknown };
    /** What this sender might say around it. Leave it out when all stands in the data. */
    envelope?: { [field: string]: unknown };
  };
  /** The secret itself goes over the wire, so nobody notices a changed body. */
  isToken?: boolean;
  /** It says when it signed, so an old one is refused. */
  isTimed?: boolean;
};
