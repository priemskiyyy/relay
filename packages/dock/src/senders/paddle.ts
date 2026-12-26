import type { PaddleEvent } from "src/types/names/PaddleEvent";
import { omit } from "src/utils/omit";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { stamped } from "src/utils/stamped";
import { toDate } from "src/utils/toDate";
import { toFields } from "src/utils/toFields";
import { toText } from "src/utils/toText";

/**
 * Paddle Billing.
 *
 * @example
 * ```ts
 * paddle({
 *   secrets: [env.PADDLE_WEBHOOK_SECRET],
 *   events: { "transaction.completed": z.object({ id: z.string() }) },
 * });
 * ```
 */
export const paddle = sender<PaddleEvent>({
  proof: stamped({
    header: "paddle-signature",
    time: "ts",
    signature: "h1",
    between: ";",
    joint: ":",
  }),
  read: ({ json }) => {
    const type = toText(pick(json, "event_type"));

    if (type === null) {
      return [];
    }

    return [
      {
        id: toText(pick(json, "event_id")),
        type,
        at: toDate(pick(json, "occurred_at")),
        data: pick(json, "data"),
        envelope: omit(json, "data"),
      },
    ];
  },
  write: ({ id, type, at, data, envelope }) => ({
    json: {
      notification_id: `ntf_${id}`,
      ...toFields(envelope),
      event_id: id,
      event_type: type,
      occurred_at: at.toISOString(),
      data,
    },
  }),
});
