import type { FoundJob } from "src/types/internal/FoundJob";
import { toLine } from "src/utils/internal/toLine";

/** `mails.letter 7, key ada`, so that somebody sees which one is meant. */
export const toTitle = (name: string, { id, key }: FoundJob) => {
  if (key === null) {
    return `${name} ${id}`;
  }

  return `${name} ${id}, key ${toLine(key)}`;
};
