import type { SlackEvent } from "src/types/names/SlackEvent";
import { hmac } from "src/utils/hmac";
import { readSeconds } from "src/utils/internal/readSeconds";
import { omit } from "src/utils/omit";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { toDate } from "src/utils/toDate";
import { toFields } from "src/utils/toFields";
import { toText } from "src/utils/toText";

const VERSION = "v0";

/** This one comes without a wrapping, and without an id. */
const BARE = "app_rate_limited";

/**
 * The Events API of Slack. The secret is the "Signing Secret" of your app. Slack asks first whether the address is yours, and Dock answers that. Buttons and commands with a slash are no events: they want an answer of yours at once, so they need an address of their own.
 *
 * @example
 * ```ts
 * slack({
 *   secrets: [env.SLACK_SIGNING_SECRET],
 *   events: { app_mention: z.object({ channel: z.string(), text: z.string() }) },
 * });
 * ```
 */
export const slack = sender<SlackEvent>({
  proof: hmac({
    as: "hex",
    find: ({ headers }) => {
      const signature = headers.get("x-slack-signature") ?? "";
      const at = readSeconds(headers.get("x-slack-request-timestamp"));

      if (at === null || !signature.startsWith(`${VERSION}=`)) {
        return null;
      }

      return { given: [signature.slice(VERSION.length + 1)], at };
    },
    message: ({ body }, at) => `${VERSION}:${(at ?? 0) / 1_000}:${body}`,
    write: (signature, now) => ({
      "x-slack-signature": `${VERSION}=${signature}`,
      "x-slack-request-timestamp": `${now / 1_000}`,
    }),
  }),
  greet: ({ json }) => {
    if (pick(json, "type") !== "url_verification") {
      return null;
    }

    return Response.json({ challenge: pick(json, "challenge") });
  },
  read: ({ json }) => {
    // The token is an old way to prove who they are, and a secret belongs into no table.
    const around = omit(json, "token");
    const data = pick(json, "event");
    const type = toText(pick(data, "type"));

    if (type !== null) {
      return [
        {
          id: toText(pick(json, "event_id")),
          type,
          at: toDate(pick(json, "event_time")),
          data,
          envelope: omit(around, "event"),
        },
      ];
    }

    const bareType = toText(pick(json, "type"));

    if (bareType === null) {
      return [];
    }

    const bare = { id: null, type: bareType, at: null, data: around };

    // Here what stands around it is what it says. Any other type without a wrapping has lost it.
    if (bareType === BARE) {
      return [{ ...bare, envelope: around }];
    }

    return [bare];
  },
  write: ({ id, type, at, data, envelope }) => {
    if (type === BARE) {
      return {
        json: {
          ...toFields(envelope),
          ...toFields(data),
          type,
          // In a test two events with the same data are two events.
          event_id: id,
        },
      };
    }

    return {
      json: {
        ...toFields(envelope),
        type: "event_callback",
        event_id: id,
        event_time: Math.floor(at.getTime() / 1_000),
        event: { ...toFields(data), type },
      },
    };
  },
});
