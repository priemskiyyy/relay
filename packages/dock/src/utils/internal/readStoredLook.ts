import type { StoredLook } from "src/types/internal/StoredLook";
import { readStoredTopic } from "src/utils/internal/readStoredTopic";
import { pick } from "src/utils/pick";
import { toText } from "src/utils/toText";

export const readStoredLook = (value: unknown): StoredLook | null => {
  const place = readStoredTopic(value);
  const id = toText(pick(value, "id"));

  if (place === null || id === null) {
    return null;
  }

  return { ...place, id };
};
