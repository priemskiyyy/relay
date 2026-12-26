import type { GithubEvent } from "src/types/names/GithubEvent";
import { bare } from "src/utils/bare";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { toFields } from "src/utils/toFields";
import { toText } from "src/utils/toText";

/** Here the action is a word that whoever calls their API has thought up. */
const FREE = "repository_dispatch";

const toType = (kind: string, action: string | null) => {
  if (action === null || kind === FREE) {
    return kind;
  }

  return `${kind}.${action}`;
};

/**
 * GitHub. It never sends anything twice by itself, so follow whatever you keep a copy of.
 *
 * GitHub signs the body and nothing else. The id of a delivery and the kind of the event stand outside, in headers, where anybody could change them. So an event is known by its kind and its body: one that you send again on their page is a duplicate here, and `replay` is the way to do it once more. After three days nobody can send it again, and then the same words are another event.
 *
 * @example
 * ```ts
 * github({
 *   secrets: [env.GITHUB_WEBHOOK_SECRET],
 *   events: { "issues.opened": z.object({ issue: z.object({ number: z.number() }) }) },
 * });
 * ```
 */
export const github = sender<GithubEvent>({
  // An address that was made with their API gets a form, unless `content_type` says otherwise.
  form: "payload",
  largest: 25 * 1_048_576,
  // On their page, and with their API, a delivery of the last three days can be sent again.
  triesFor: "3d",
  proof: bare({ header: "x-hub-signature-256", prefix: "sha256=", as: "hex" }),
  read: ({ json, headers }) => {
    const kind = toText(headers.get("x-github-event"));

    if (kind === null) {
      return [];
    }

    return [
      {
        id: null,
        type: toType(kind, toText(pick(json, "action"))),
        at: null,
        data: json,
      },
    ];
  },
  write: ({ id, type, data }) => {
    const [kind = "", action] = type.split(".");

    // In a test two events with the same data are two events. So the id goes where it is signed.
    return {
      json: {
        ...toFields(data),
        // A kind without actions may have a word there that is no part of its name.
        ...(action !== undefined && { action }),
        delivery: id,
      },
      headers: { "x-github-event": kind, "x-github-delivery": id },
    };
  },
});
