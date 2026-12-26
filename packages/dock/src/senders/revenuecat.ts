import { omit } from "src/utils/omit";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { stamped } from "src/utils/stamped";
import { toDate } from "src/utils/toDate";
import { toFields } from "src/utils/toFields";
import { toText } from "src/utils/toText";

/**
 * RevenueCat. It tries five times and gives up within hours, so follow your customers and ask for each once a day.
 *
 * @example
 * ```ts
 * revenuecat({
 *   secrets: [env.REVENUECAT_WEBHOOK_SECRET],
 *   follow: {
 *     customer: follow({
 *       on: ["*"],
 *       data: z.object({ app_user_id: z.string().optional() }),
 *       id: ({ app_user_id: id }) => id ?? null,
 *     }),
 *   },
 * });
 * ```
 */
export const revenuecat = sender({
  proof: stamped({
    header: "x-revenuecat-webhook-signature",
    time: "t",
    signature: "v1",
    between: ",",
    joint: ".",
  }),
  read: ({ json }) => {
    const data = pick(json, "event");
    const type = toText(pick(data, "type"));

    if (type === null) {
      return [];
    }

    return [
      {
        id: toText(pick(data, "id")),
        type,
        at: toDate(pick(data, "event_timestamp_ms")),
        data,
        envelope: omit(json, "event"),
      },
    ];
  },
  write: ({ id, type, at, data, envelope }) => ({
    json: {
      api_version: "1.0",
      ...toFields(envelope),
      event: {
        ...toFields(data),
        id,
        type,
        event_timestamp_ms: at.getTime(),
      },
    },
  }),
});
