import { answerChallenge } from "src/utils/internal/standard/answerChallenge";
import { createStandardProof } from "src/utils/internal/standard/createStandardProof";
import { readHeader } from "src/utils/internal/standard/readHeader";
import { omit } from "src/utils/omit";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { toDate } from "src/utils/toDate";
import { toFields } from "src/utils/toFields";
import { toText } from "src/utils/toText";

/**
 * Everybody who follows Standard Webhooks, such as Svix, Clerk and Resend.
 *
 * @example
 * ```ts
 * standard({
 *   secrets: [env.CLERK_WEBHOOK_SECRET],
 *   events: { "user.created": z.object({ id: z.string() }) },
 * });
 * ```
 */
export const standard = sender(
  ({
    endpoint = "",
  }: {
    /** The id of your address there. Only keys that come in pairs, `whpk_…`, need it: what they sign says for which address it is. */
    endpoint?: string;
  }) => ({
    proof: createStandardProof(endpoint),
    greet: (asked) => answerChallenge(asked, endpoint),
    read: ({ json, headers }) => {
      const type = toText(pick(json, "type"));

      if (type === null) {
        return [];
      }

      return [
        {
          id: readHeader(headers, "id"),
          type,
          at: toDate(pick(json, "timestamp") ?? pick(json, "created_at")),
          data: pick(json, "data"),
          envelope: omit(json, "data"),
        },
      ];
    },
    write: ({ id, type, at, data, envelope }) => ({
      json: {
        ...toFields(envelope),
        type,
        timestamp: at.toISOString(),
        data,
      },
      headers: { "webhook-id": id },
    }),
  }),
);
