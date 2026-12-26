import type { PartOrder } from "@priemskiyyy/relay";
import type { StoredLook } from "src/types/internal/StoredLook";
import { toKey } from "src/utils/internal/toKey";

/** Many events about the same one are one look, until it starts. And no two looks at the same one run beside each other, or the older answer could be saved last. */
export const toLook = async (look: StoredLook): Promise<PartOrder> => {
  const place = `${look.sender}.${look.topic}:${await toKey(look.id)}`;

  return {
    job: "follow",
    input: look,
    key: place,
    until: "started",
    lane: place,
  };
};
