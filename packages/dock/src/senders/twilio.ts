import { createTwilioProof } from "src/utils/internal/twilio/createTwilioProof";
import { omit } from "src/utils/omit";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { toDate } from "src/utils/toDate";
import { toFields } from "src/utils/toFields";
import { toText } from "src/utils/toText";

type TwilioOptions = {
  /** The address that you gave them, letter by letter. They sign it, and behind a proxy your server sees another one. */
  address: string;
};

/**
 * The Event Streams of Twilio, with a webhook as their sink, and `POST` as its method. The secret is the auth token of your account.
 *
 * What Twilio sends to a `StatusCallback` is something else, and is refused here: a form without an id, so nobody could tell a copy from a new one.
 *
 * @example
 * ```ts
 * twilio({
 *   secrets: [env.TWILIO_AUTH_TOKEN],
 *   address: "https://shop.com/webhooks/twilio",
 *   events: { "com.twilio.messaging.message.delivered": z.object({ messageSid: z.string() }) },
 * });
 * ```
 */
export const twilio = sender<`com.twilio.${string}`, false, TwilioOptions>(
  ({ address }) => ({
    proof: createTwilioProof(address),
    // They do not say how many events come at once, and a batch that is refused is lost.
    largest: 5 * 1_048_576,
    read: ({ json }) =>
      // Their docs speak of a list. What they get no for, they never send again, so one alone is read as well.
      [json].flat().flatMap((event) => {
        const type = toText(pick(event, "type"));

        if (type === null) {
          return [];
        }

        return [
          {
            id: toText(pick(event, "id")),
            type,
            at: toDate(pick(event, "time")),
            data: pick(event, "data"),
            envelope: omit(event, "data"),
          },
        ];
      }),
    write: ({ id, type, at, data, envelope }) => ({
      json: [
        {
          specversion: "1.0",
          datacontenttype: "application/json",
          ...toFields(envelope),
          id,
          type,
          time: at.toISOString(),
          data,
        },
      ],
    }),
  }),
);
