import type { StripeEvent } from "src/types/names/StripeEvent";
import { omit } from "src/utils/omit";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { stamped } from "src/utils/stamped";
import { toDate } from "src/utils/toDate";
import { toFields } from "src/utils/toFields";
import { toText } from "src/utils/toText";

/**
 * Stripe: the events that have everything in them, and the thin ones that only say whom they are about.
 *
 * @example
 * ```ts
 * stripe({
 *   secrets: [env.STRIPE_WEBHOOK_SECRET],
 *   events: { "invoice.paid": z.object({ customer: z.string(), total: z.number() }) },
 * });
 * ```
 */
export const stripe = sender<
  StripeEvent | `v1.${string}` | `v2.${string}`,
  true
>({
  proof: stamped({
    header: "stripe-signature",
    time: "t",
    signature: "v1",
    between: ",",
    joint: ".",
  }),
  isListed: true,
  typesAtOnce: 20,
  read: ({ json }) => {
    const type = toText(pick(json, "type"));

    if (type === null) {
      return [];
    }

    const about = pick(json, "related_object");

    return [
      {
        id: toText(pick(json, "id")),
        type,
        at: toDate(pick(json, "created")),
        data: about ?? pick(json, "data", "object") ?? {},
        envelope: omit(omit(json, "related_object"), "data", "object"),
      },
    ];
  },
  write: ({ id, type, at, data, envelope }) => ({
    json: {
      ...toFields(envelope),
      id,
      type,
      created: Math.floor(at.getTime() / 1_000),
      data: { ...toFields(pick(envelope, "data")), object: toFields(data) },
    },
  }),
});
