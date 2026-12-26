import type { DockPlace } from "src/types/internal/DockPlace";
import type { Senders } from "src/types/Senders";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";
import { isSearched } from "src/utils/internal/isSearched";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";

const isSize = (bytes: number) => Number.isInteger(bytes) && bytes > 0;

/** Told at the start, and not by the first webhook. */
export const checkOptions = (
  senders: Senders,
  { again, keep, largest }: Pick<DockPlace, "again" | "keep" | "largest">,
) => {
  const kept = toMilliseconds(keep);

  if (kept < toMilliseconds("1d")) {
    throw createConfigurationError(
      `\`keep\` is ${keep}, and senders try for days. What is forgotten earlier than after a day would be done again.`,
    );
  }

  if (
    kept < 2 * toMilliseconds(again) &&
    Object.values(senders).some(isSearched)
  ) {
    throw createConfigurationError(
      `\`keep\` is ${keep}, and \`again\` is ${again}. Lost events are asked for that often, and Dock has to know twice as long what was done, or it is done again.`,
    );
  }

  if (largest !== null && !isSize(largest)) {
    throw createConfigurationError(
      `\`largest\` is ${largest}, and has to be a number of bytes.`,
    );
  }
};
