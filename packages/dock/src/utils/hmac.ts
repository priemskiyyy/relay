import type { Delivery } from "src/types/Delivery";
import type { HmacOptions } from "src/types/HmacOptions";
import type { Proof } from "src/types/Proof";
import { complainAboutKey } from "src/utils/internal/complainAboutKey";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";
import { fromBase64 } from "src/utils/internal/fromBase64";
import { fromHex } from "src/utils/internal/fromHex";
import { isSame } from "src/utils/internal/isSame";
import { isTooOld } from "src/utils/internal/isTooOld";
import { signHmac } from "src/utils/internal/signHmac";
import { toBase64 } from "src/utils/internal/toBase64";
import { toBytes } from "src/utils/internal/toBytes";
import { toHex } from "src/utils/internal/toHex";

const CODES = {
  hex: { encode: toHex, decode: fromHex },
  base64: { encode: toBase64, decode: fromBase64 },
};

/**
 * A signature with a secret that both of you have. Almost everybody does it like this, and `stamped` and `bare` are the two usual ways.
 *
 * @example
 * ```ts
 * const proof = hmac({
 *   as: "hex",
 *   find: ({ headers }) => ({ given: [headers.get("x-signature") ?? ""], at: null }),
 *   message: ({ body }) => `v0:${body}`,
 *   write: (signature) => ({ "x-signature": signature }),
 * });
 * ```
 */
export const hmac = ({
  as,
  hash = "SHA-256",
  key: toKey = toBytes,
  find,
  message,
  write,
}: HmacOptions): Proof => {
  const { encode, decode } = CODES[as];

  const sign = async (
    delivery: Delivery,
    { secret, at }: { secret: string; at: number | null },
  ) => {
    const key = toKey(secret);

    if (key === null) {
      throw createConfigurationError("a secret is not readable.");
    }

    return signHmac(key, message(delivery, at), hash);
  };

  return {
    complain: (secret) => complainAboutKey(toKey(secret)),
    refuse: async (delivery, secrets) => {
      const found = find(delivery);

      if (found === null || found.given.length === 0) {
        return "no signature";
      }

      const { given, at } = found;

      // One for each secret, however many signatures a stranger writes into a header.
      const right = await Promise.all(
        secrets.map((secret) => sign(delivery, { secret, at })),
      );

      const isRight = given.some((text) => {
        const bytes = decode(text);

        return bytes !== null && right.some((one) => isSame(one, bytes));
      });

      if (!isRight) {
        return "wrong signature";
      }

      if (at !== null && isTooOld(at, delivery.now)) {
        return "too old";
      }

      return null;
    },
    sign: async (delivery, secret) => {
      // Whoever writes the time writes it in seconds.
      const now = Math.floor(delivery.now / 1_000) * 1_000;
      const signature = await sign(delivery, { secret, at: now });

      return write(encode(signature), now);
    },
  };
};
