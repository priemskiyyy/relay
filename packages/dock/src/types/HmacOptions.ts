import type { Delivery } from "src/types/Delivery";
import type { FoundSignatures } from "src/types/FoundSignatures";

/**
 * How somebody signs with a shared secret, and where the signature stands.
 *
 * @example
 * ```ts
 * const options: HmacOptions = { as: "hex", find, message: ({ body }) => body, write };
 * ```
 */
export type HmacOptions = {
  as: "hex" | "base64";
  /** SHA-256, if you do not say otherwise. */
  hash?: "SHA-1" | "SHA-256";
  /** From the secret as they show it to the key. `null` when it is none. Without it, the letters are the key. */
  key?: (secret: string) => Uint8Array<ArrayBuffer> | null;
  /** Their signatures. `null` when there are none, or when the time is not readable. */
  find: (delivery: Delivery) => FoundSignatures | null;
  /** What they sign, letter by letter. */
  message: (delivery: Delivery, at: number | null) => string;
  /** The headers around a signature, for tests. */
  write: (signature: string, now: number) => { [header: string]: string };
};
