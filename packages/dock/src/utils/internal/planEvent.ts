import type { Duration, PartOrder } from "@priemskiyyy/relay";
import type { Heard } from "src/types/Heard";
import type { PlannedEvent } from "src/types/internal/PlannedEvent";
import type { StoredEvent } from "src/types/internal/StoredEvent";
import type { Sender } from "src/types/Sender";
import { fitsPattern } from "src/utils/internal/fitsPattern";
import { toFingerprint } from "src/utils/internal/toFingerprint";
import { toKey } from "src/utils/internal/toKey";
import { toLook } from "src/utils/internal/toLook";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";

/** Nobody tries for longer than this, as far as we know. */
const A_WEEK = "7d";

/** The same words again are the same event only for as long as they try. After that, somebody has done the same thing once more. */
const toUntil = (id: string | null, sender: Sender, keep: Duration) => {
  const { triesFor = A_WEEK } = sender.spec;

  if (id === null && toMilliseconds(triesFor) < toMilliseconds(keep)) {
    return triesFor;
  }

  return keep;
};

/** A sender of your own may read a time that is none, and nothing could store that. */
const readTime = (at: Date | null) => {
  if (at === null || Number.isNaN(at.getTime())) {
    return null;
  }

  return at;
};

/** The looks at those whom it is about, for each topic that wants to hear of it. */
const planTopics = async (
  sender: Sender,
  stored: StoredEvent,
  { until, envelope }: { until: Duration; envelope: unknown },
) => {
  const { sender: name } = stored;
  const orders: PartOrder[] = [];

  for (const [topic, { on, read, hasEnvelope }] of Object.entries(
    sender.follow,
  )) {
    if (!on.some((pattern) => fitsPattern(pattern, stored.type))) {
      continue;
    }

    const whom = await read(stored.data, envelope);

    if (whom.status === "known") {
      const looks = whom.ids.map((id) => toLook({ sender: name, topic, id }));

      orders.push(...(await Promise.all(looks)));
      continue;
    }

    // One that no longer says whom it is about is kept too. Its job fails with the reason, so somebody sees it.
    orders.push({
      job: "",
      input: {
        ...stored,
        topic,
        ...(hasEnvelope && { envelope }),
      },
      key: `${name}.${topic}:${await toKey(stored.id)}`,
      until,
      lane: name,
    });
  }

  return orders;
};

/** What one event means here. No orders at all: nobody wants it. `signed` is what is known of one without an id. */
export const planEvent = async (
  sender: Sender,
  { signed, ...heard }: Heard & { signed: string },
  { name, keep }: { name: string; keep: Duration },
): Promise<PlannedEvent> => {
  const { type, data = null, envelope } = heard;
  const at = readTime(heard.at);

  // Two different events may have the same body, like `orders/create` and `orders/updated` of Shopify. So the type belongs to it.
  const id = heard.id ?? (await toFingerprint(`${type}\n${signed}`));

  const until = toUntil(heard.id, sender, keep);

  const stored: StoredEvent = {
    sender: name,
    id,
    type,
    at: at?.toISOString() ?? null,
    data,
    topic: null,
  };

  const planned = {
    event: { id, type, at },
    others: await planTopics(sender, stored, { until, envelope }),
  };

  if (!Object.hasOwn(sender.events, type)) {
    return { ...planned, own: null };
  }

  return {
    ...planned,
    own: {
      job: "",
      // Data about people is not stored for nothing.
      input: {
        ...stored,
        ...(sender.envelope !== null && { envelope }),
      },
      key: `${name}:${await toKey(id)}`,
      until,
      lane: name,
    },
  };
};
