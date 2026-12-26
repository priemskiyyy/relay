/** `isExtra` is one search besides the usual ones, and orders no next one. */
export type StoredSearch = {
  sender: string;
  /** In milliseconds. */
  since: number;
  /** What the app wanted to hear of when this was ordered. A name that is newer than this is asked for from the next search on. */
  types: string[];
  isExtra: boolean;
};
