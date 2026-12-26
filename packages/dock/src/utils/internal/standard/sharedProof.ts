import { hmac } from "src/utils/hmac";
import { readSeconds } from "src/utils/internal/readSeconds";
import { listSignatures } from "src/utils/internal/standard/listSignatures";
import { readHeader } from "src/utils/internal/standard/readHeader";
import { toMessage } from "src/utils/internal/standard/toMessage";
import { toSharedKey } from "src/utils/internal/standard/toSharedKey";

/** One secret that both of you have: `whsec_…`. */
export const sharedProof = hmac({
  as: "base64",
  key: toSharedKey,
  find: (delivery) => {
    const at = readSeconds(readHeader(delivery.headers, "timestamp"));

    if (at === null) {
      return null;
    }

    return { at, given: listSignatures(delivery, "v1") };
  },
  message: toMessage,
  write: (signature, now) => ({
    "webhook-timestamp": `${now / 1_000}`,
    "webhook-signature": `v1,${signature}`,
  }),
});
