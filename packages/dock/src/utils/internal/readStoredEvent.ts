import type { StoredEvent } from "src/types/internal/StoredEvent";
import { pick } from "src/utils/pick";
import { toText } from "src/utils/toText";

export const readStoredEvent = (value: unknown): StoredEvent | null => {
  const sender = toText(pick(value, "sender"));
  const id = toText(pick(value, "id"));
  const type = toText(pick(value, "type"));

  if (sender === null || id === null || type === null) {
    return null;
  }

  return {
    sender,
    id,
    type,
    at: toText(pick(value, "at")),
    data: pick(value, "data"),
    envelope: pick(value, "envelope"),
    topic: toText(pick(value, "topic")),
  };
};
