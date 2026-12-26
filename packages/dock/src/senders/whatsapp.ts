import type { Draft } from "src/types/Draft";
import type { Heard } from "src/types/Heard";
import { bare } from "src/utils/bare";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";
import { isSameText } from "src/utils/internal/isSameText";
import { omit } from "src/utils/omit";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { toDate } from "src/utils/toDate";
import { toFields } from "src/utils/toFields";
import { toItems } from "src/utils/toItems";
import { toText } from "src/utils/toText";

const readMessage = (value: unknown, message: unknown): Heard => ({
  id: toText(pick(message, "id")),
  type: `message.${toText(pick(message, "type")) ?? "unknown"}`,
  at: toDate(pick(message, "timestamp")),
  data: {
    ...toFields(message),
    phone: pick(value, "metadata", "phone_number_id"),
    contacts: pick(value, "contacts"),
  },
});

const readStatus = (value: unknown, status: unknown): Heard => {
  const type = `status.${toText(pick(status, "status")) ?? "unknown"}`;
  const id = toText(pick(status, "id"));

  return {
    // One message is sent, delivered and read, and all three have its id.
    id: id === null ? null : `${id}:${type}`,
    type,
    at: toDate(pick(status, "timestamp")),
    data: {
      ...toFields(status),
      phone: pick(value, "metadata", "phone_number_id"),
    },
  };
};

const listEvents = (change: unknown): Heard[] => {
  const value = pick(change, "value");

  const heard = [
    ...toItems(pick(value, "messages")).map((one) => readMessage(value, one)),
    ...toItems(pick(value, "statuses")).map((one) => readStatus(value, one)),
  ];

  const field = toText(pick(change, "field"));

  if (heard.length > 0 || field === null) {
    return heard;
  }

  return [{ id: null, type: field, at: null, data: value }];
};

/** All that one account of theirs says at once. Whose it is stands only around it. */
const readEntry = (entry: unknown) => {
  const envelope = omit(entry, "changes");

  return toItems(pick(entry, "changes"))
    .flatMap(listEvents)
    .map((heard) => ({ ...heard, envelope }));
};

/** A message, what became of one of yours, or whatever else they tell, under its own name. */
const writeChange = ({ id, type, at, data }: Draft) => {
  const { phone = "1", contacts, ...fields } = toFields(data);
  const metadata = { phone_number_id: phone };
  const timestamp = `${Math.floor(at.getTime() / 1_000)}`;
  const one = { ...fields, id, timestamp };
  const [kind, name] = type.split(".");

  if (kind === "status") {
    const statuses = [{ ...one, status: name }];

    return { field: "messages", value: { metadata, statuses } };
  }

  if (kind === "message") {
    const messages = [{ ...one, type: name }];

    return { field: "messages", value: { metadata, contacts, messages } };
  }

  // In a test two events with the same data are two events. So the id goes where it is signed.
  return { field: type, value: { ...toFields(data), delivery: id } };
};

/** The word of an environment, as `dock` reads a secret. Without one, whoever sends none would be right. */
const readToken = (verifyToken: unknown) => {
  const word = typeof verifyToken === "string" ? verifyToken.trim() : "";

  if (word === "") {
    throw createConfigurationError(
      "`verifyToken` of WhatsApp is missing. It is the word that you typed next to the address on their page.",
    );
  }

  return word;
};

/**
 * WhatsApp, straight from Meta. One request may have many messages in it, and each is an event of its own: `message.text`, `message.image`, `status.delivered`. The secret is that of your app. It tries for up to 7 days, and nothing can be asked for later.
 *
 * @example
 * ```ts
 * whatsapp({
 *   secrets: [env.META_APP_SECRET],
 *   verifyToken: env.WHATSAPP_VERIFY_TOKEN,
 *   events: { "message.text": z.object({ from: z.string(), text: z.object({ body: z.string() }) }) },
 * });
 * ```
 */
export const whatsapp = sender(
  ({
    verifyToken,
  }: {
    /** The word that you typed next to the address on their page. */
    verifyToken: string;
  }) => {
    const token = readToken(verifyToken);

    return {
      largest: 3 * 1_048_576,
      proof: bare({
        header: "x-hub-signature-256",
        prefix: "sha256=",
        as: "hex",
      }),
      greet: async ({ url: { searchParams } }) => {
        if (searchParams.get("hub.mode") !== "subscribe") {
          return null;
        }

        const word = searchParams.get("hub.verify_token") ?? "";

        if (!(await isSameText(word, token))) {
          return Response.json(
            { answer: "refused", reason: "wrong token" },
            { status: 403 },
          );
        }

        // As plain text, so that no browser reads what a stranger wrote there as a page.
        return new Response(searchParams.get("hub.challenge"), {
          headers: { "content-type": "text/plain" },
        });
      },
      read: ({ json }) => toItems(pick(json, "entry")).flatMap(readEntry),
      write: (draft) => ({
        json: {
          object: "whatsapp_business_account",
          entry: [
            {
              id: "1",
              ...toFields(draft.envelope),
              changes: [writeChange(draft)],
            },
          ],
        },
      }),
    };
  },
);
