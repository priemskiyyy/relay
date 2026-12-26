import type { StoredTopic } from "src/types/internal/StoredTopic";
import { pick } from "src/utils/pick";
import { toText } from "src/utils/toText";

export const readStoredTopic = (value: unknown): StoredTopic | null => {
  const sender = toText(pick(value, "sender"));
  const topic = toText(pick(value, "topic"));

  if (sender === null || topic === null) {
    return null;
  }

  return { sender, topic };
};
