import type { Delivery } from "src/types/Delivery";
import type { Proof } from "src/types/Proof";
import { createInputError } from "src/utils/internal/createInputError";
import { fromBase64 } from "src/utils/internal/fromBase64";
import { hash } from "src/utils/internal/hash";
import { isTooOld } from "src/utils/internal/isTooOld";
import { readSeconds } from "src/utils/internal/readSeconds";
import { listSignatures } from "src/utils/internal/standard/listSignatures";
import { pairKeys } from "src/utils/internal/standard/pairKeys";
import { readHeader } from "src/utils/internal/standard/readHeader";
import { toMessage } from "src/utils/internal/standard/toMessage";
import { toBase64 } from "src/utils/internal/toBase64";

/** A stranger may write as many signatures into a header as fit, and each costs time. */
const MOST_SIGNATURES = 10;

/** A pair of keys: what you have checks, and cannot sign. The same keys may serve every address of theirs, so what they sign says for which one it is. */
export const createPairedProof = (endpoint: string): Proof => {
  const toHash = async (delivery: Delivery, at: number) =>
    hash(`${endpoint}.${toMessage(delivery, at)}`);

  return {
    complain: (secret) => {
      if (!pairKeys.isReadable(secret)) {
        return "is not a key of 32 bytes";
      }

      return null;
    },
    refuse: async (delivery, secrets) => {
      const at = readSeconds(readHeader(delivery.headers, "timestamp"));

      const given = listSignatures(delivery, "v2a").slice(0, MOST_SIGNATURES);

      if (at === null || given.length === 0) {
        return "no signature";
      }

      const message = await toHash(delivery, at);

      const answers = await Promise.all(
        given.flatMap((one) => {
          const signature = fromBase64(one);

          if (signature === null) {
            return [];
          }

          return secrets.map((secret) =>
            pairKeys.verify(secret, signature, message),
          );
        }),
      );

      if (!answers.includes(true)) {
        return "wrong signature";
      }

      if (isTooOld(at, delivery.now)) {
        return "too old";
      }

      return null;
    },
    sign: async (delivery, secret) => {
      if (!pairKeys.isPrivate(secret)) {
        throw createInputError(
          'a public key cannot sign. In your tests, give the sender the key that begins with "whsk_".',
        );
      }

      const now = Math.floor(delivery.now / 1_000) * 1_000;

      const signature = await pairKeys.sign(
        secret,
        await toHash(delivery, now),
      );

      return {
        "webhook-timestamp": `${now / 1_000}`,
        "webhook-signature": `v2a,${toBase64(signature)}`,
      };
    },
  };
};
