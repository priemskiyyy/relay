import { createInputError } from "src/utils/internal/createInputError";
import { toSavable } from "src/utils/internal/toSavable";

/** An index of PostgreSQL takes about 2,700 bytes, and a character has up to four. */
const LONGEST = 500;

/** Refuses a key or a lane that a store could not keep, instead of shortening it: two of them might become the same. */
export const checkLabel = (
  name: string,
  { from, text }: { from: string; text: string },
) => {
  if (text.length > LONGEST) {
    throw createInputError(
      name,
      `${from} gives a text of ${text.length} characters, and ${LONGEST} are the most`,
    );
  }

  if (toSavable(text) !== text) {
    throw createInputError(
      name,
      `${from} gives a text with a zero character or half of an emoji, which no database takes`,
    );
  }
};
