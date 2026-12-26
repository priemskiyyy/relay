import {
  pick,
  sender,
  stamped,
  toDate,
  toFields,
  toText,
} from "@priemskiyyy/dock";

/** A sender that is not in the package. `read` is what they send, and `write` is the way back, for your tests. */
export const acme = sender<"order.paid" | "order.sent">({
  // The header is `acme-signature: t=1735000000,v1=5257a8…`, and they sign `1735000000.{"id":…}`.
  proof: stamped({
    header: "acme-signature",
    time: "t",
    signature: "v1",
    between: ",",
    joint: ".",
  }),
  read: ({ json }) => {
    const type = toText(pick(json, "event"));

    if (type === null) {
      return [];
    }

    return [
      {
        id: toText(pick(json, "id")),
        type,
        at: toDate(pick(json, "sent_at")),
        data: pick(json, "order"),
      },
    ];
  },
  write: ({ id, type, at, data }) => ({
    json: { id, event: type, sent_at: at.toISOString(), order: toFields(data) },
  }),
});
