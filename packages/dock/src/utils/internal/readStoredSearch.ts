import type { StoredSearch } from "src/types/internal/StoredSearch";
import { pick } from "src/utils/pick";
import { toItems } from "src/utils/toItems";
import { toText } from "src/utils/toText";

export const readStoredSearch = (value: unknown): StoredSearch | null => {
  const sender = toText(pick(value, "sender"));
  const since = pick(value, "since");

  if (sender === null || typeof since !== "number") {
    return null;
  }

  const types = toItems(pick(value, "types")).flatMap(
    (type) => toText(type) ?? [],
  );

  return { sender, since, types, isExtra: pick(value, "isExtra") === true };
};
