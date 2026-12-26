import type { TelegramEvent } from "src/types/names/TelegramEvent";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { toDate } from "src/utils/toDate";
import { toFields } from "src/utils/toFields";
import { token } from "src/utils/token";
import { toText } from "src/utils/toText";

/**
 * Telegram. The secret is the `secret_token` that you gave to `setWebhook`, and a type is what the update has in it. It keeps an update for 24 hours at most.
 *
 * Telegram signs nothing: whoever has the secret can say anything. Use a long one, and only over https.
 *
 * @example
 * ```ts
 * telegram({
 *   secrets: [env.TELEGRAM_SECRET_TOKEN],
 *   events: { message: z.object({ chat: z.object({ id: z.number() }), text: z.string().optional() }) },
 * });
 * ```
 */
export const telegram = sender<TelegramEvent>({
  proof: token({ header: "x-telegram-bot-api-secret-token" }),
  read: ({ json }) => {
    const type = Object.keys(toFields(json)).find((key) => key !== "update_id");

    if (type === undefined) {
      return [];
    }

    return [
      {
        id: toText(pick(json, "update_id")),
        type,
        at: toDate(pick(json, type, "date")),
        data: pick(json, type),
      },
    ];
  },
  write: ({ id, type, data }) => ({ json: { update_id: id, [type]: data } }),
});
