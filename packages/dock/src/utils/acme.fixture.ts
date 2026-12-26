import { bare } from "src/utils/bare";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { toText } from "src/utils/toText";

/** A sender as an app would write it. It signs the body, names its events, and has no list of them. */
export const acme = sender<"order.paid" | "order.sent" | "refund">({
  proof: bare({ header: "x-acme-signature", as: "hex" }),
  read: ({ json }) => {
    const type = toText(pick(json, "kind"));

    if (type === null) {
      return [];
    }

    return [
      {
        id: toText(pick(json, "id")),
        type,
        at: null,
        data: pick(json, "body"),
      },
    ];
  },
  write: ({ id, type, data }) => ({ json: { id, kind: type, body: data } }),
});
