import type { Proof } from "src/types/Proof";
import { complainAboutKey } from "src/utils/internal/complainAboutKey";
import { isSameText } from "src/utils/internal/isSameText";
import { toBytes } from "src/utils/internal/toBytes";

/**
 * The secret itself stands in a header. Weaker than a signature: it goes over the wire each time, and says nothing about the body.
 *
 * @example
 * ```ts
 * const proof = token({ header: "x-telegram-bot-api-secret-token" });
 * ```
 */
export const token = ({
  header,
  prefix = "",
}: {
  header: string;
  /** What stands before the secret, like `Bearer `. */
  prefix?: string;
}): Proof => ({
  complain: (secret) => complainAboutKey(toBytes(secret)),
  refuse: async ({ headers }, secrets) => {
    const given = headers.get(header);

    if (given === null || given === "") {
      return "no signature";
    }

    const answers = await Promise.all(
      secrets.map((secret) => isSameText(`${prefix}${secret}`, given)),
    );

    if (!answers.includes(true)) {
      return "wrong signature";
    }

    return null;
  },
  sign: async (_, secret) => ({ [header]: `${prefix}${secret}` }),
});
