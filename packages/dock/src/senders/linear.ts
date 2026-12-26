import type { LinearThing } from "src/types/names/LinearThing";
import { bare } from "src/utils/bare";
import { readJson } from "src/utils/internal/readJson";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { toDate } from "src/utils/toDate";
import { toFields } from "src/utils/toFields";
import { toText } from "src/utils/toText";

const readTime = (body: string) => {
  const time = pick(readJson(body)?.json, "webhookTimestamp");

  if (typeof time !== "number") {
    return null;
  }

  return time;
};

/**
 * Linear. A type is the thing and what happened to it: `Issue.create`, `Issue.update`, `Issue.remove`. It wants an answer in 5 seconds, and tries after 1 minute, 1 hour and 6 hours.
 *
 * Its id stands in a header that is not signed. Somebody who has caught a request can send it once more with another id, for the five minutes in which its time is new enough.
 *
 * @example
 * ```ts
 * linear({
 *   secrets: [env.LINEAR_WEBHOOK_SECRET],
 *   events: { "Issue.create": z.object({ data: z.object({ title: z.string() }) }) },
 * });
 * ```
 */
export const linear = sender<`${LinearThing}.${string}`>({
  largest: 5 * 1_048_576,
  proof: bare({ header: "linear-signature", as: "hex", at: readTime }),
  read: ({ json, headers }) => {
    const thing = toText(pick(json, "type"));
    const action = toText(pick(json, "action"));

    if (thing === null || action === null) {
      return [];
    }

    return [
      {
        id: toText(headers.get("linear-delivery")),
        type: `${thing}.${action}`,
        at: toDate(pick(json, "createdAt")),
        data: json,
      },
    ];
  },
  write: ({ id, type, at, now = at.getTime(), data }) => {
    const [thing = "", action = ""] = type.split(".");

    return {
      json: {
        ...toFields(data),
        type: thing,
        action,
        createdAt: at.toISOString(),
        webhookTimestamp: now,
      },
      headers: { "linear-delivery": id, "linear-event": thing },
    };
  },
});
