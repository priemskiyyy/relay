import type { Delivery } from "src/types/Delivery";
import type { Disproof } from "src/types/Disproof";

/**
 * How a sender proves that it is who it says. `stamped`, `bare`, `hmac`, `token` and `basic` make one.
 *
 * @example
 * ```ts
 * const proof: Proof = bare({ header: "x-acme-signature", as: "hex" });
 * ```
 */
export type Proof = {
  /** What is wrong with this secret, before anything comes. `null` when nothing is. */
  complain: (secret: string) => string | null;
  /** `null` when one of the secrets proves it. */
  refuse: (delivery: Delivery, secrets: string[]) => Promise<Disproof | null>;
  /** Their side, for tests and for commands: the headers that prove it. */
  sign: (
    delivery: Delivery,
    secret: string,
  ) => Promise<{ [header: string]: string }>;
};
