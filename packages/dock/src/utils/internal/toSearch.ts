import type { PartOrder } from "@priemskiyyy/relay";
import type { StoredSearch } from "src/types/internal/StoredSearch";

const toSearchKey = ({ sender, isExtra }: StoredSearch) => {
  if (isExtra) {
    return null;
  }

  return sender;
};

/** One usual search waits for each sender, and one extra for each time that somebody asks. */
export const toSearch = (
  search: StoredSearch,
  when: Pick<PartOrder, "in"> = {},
): PartOrder => ({
  job: "missed",
  input: search,
  key: toSearchKey(search),
  until: "started",
  lane: search.sender,
  ...when,
});
