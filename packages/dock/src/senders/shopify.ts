import { bare } from "src/utils/bare";
import { sender } from "src/utils/sender";
import { toDate } from "src/utils/toDate";
import { toFields } from "src/utils/toFields";
import { toText } from "src/utils/toText";

const SIGNATURE = "x-shopify-hmac-sha256";

/** What stands around an event stands in their headers: which shop it is, and in which version of their API. The signature belongs into no table. */
const readAround = (headers: Headers) =>
  Object.fromEntries(
    Array.from(headers).filter(
      ([name]) => name.startsWith("x-shopify-") && name !== SIGNATURE,
    ),
  );

const writeAround = (envelope: unknown) =>
  Object.fromEntries(
    Object.entries(toFields(envelope)).map(([name, value]) => [
      name,
      toText(value) ?? "",
    ]),
  );

/**
 * Shopify. The secret is that of your app, and a type is their topic: `orders/create`. After 8 tries in 4 hours it removes your subscription.
 *
 * Like GitHub, it signs the body and nothing else, so its id proves nothing, and an event is known by its topic and its body.
 *
 * Which shop it is stands in `envelope`, as `x-shopify-shop-domain`. It is not signed either: somebody who has caught a request can send it once more for another shop.
 *
 * @example
 * ```ts
 * shopify({
 *   secrets: [env.SHOPIFY_API_SECRET],
 *   events: { "orders/create": z.object({ id: z.number() }) },
 * });
 * ```
 */
export const shopify = sender({
  // It tries for four hours.
  triesFor: "1d",
  proof: bare({ header: SIGNATURE, as: "base64" }),
  read: ({ json, headers }) => {
    const type = toText(headers.get("x-shopify-topic"));

    if (type === null) {
      return [];
    }

    return [
      {
        id: null,
        type,
        at: toDate(headers.get("x-shopify-triggered-at")),
        data: json,
        envelope: readAround(headers),
      },
    ];
  },
  write: ({ id, type, at, data, envelope }) => ({
    json: { ...toFields(data), delivery: id },
    headers: {
      ...writeAround(envelope),
      "x-shopify-topic": type,
      "x-shopify-triggered-at": at.toISOString(),
    },
  }),
});
