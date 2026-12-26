import type { PartOrder } from "@priemskiyyy/relay";
import type { StoredTopic } from "src/types/internal/StoredTopic";

export const toEveryone = (topic: StoredTopic): PartOrder => {
  const place = `${topic.sender}.${topic.topic}`;

  return {
    job: "everyone",
    input: topic,
    key: place,
    until: "started",
    lane: place,
  };
};
