import { createInputError } from "src/utils/internal/createInputError";
import { findLoss } from "src/utils/internal/findLoss";
import { toReason } from "src/utils/internal/toReason";

/** JSON writes the zero character and half of an emoji as an escape. A backslash before the escape makes it plain text. */
const UNSAVABLE = /(?<!\\)(?:\\\\)*\\u(?:0000|d[89a-f][0-9a-f]{2})/i;

/** A date that does not exist writes itself as `null`, and `z.coerce.date()` makes the first day of 1970 of that. */
const findNull = (given: unknown, written: unknown) => {
  if (written !== null || typeof given !== "object" || given === null) {
    return undefined;
  }

  return `this ${given.constructor.name} would come back as null`;
};

/** What `JSON.stringify` calls with everything that it writes. */
function refuseLoss(this: object, name: string, value: unknown) {
  const loss = findLoss(value) ?? findNull(Reflect.get(this, name), value);

  if (loss !== undefined) {
    throw new TypeError(loss);
  }

  return value;
}

const write = (name: string, value: unknown): string | undefined => {
  try {
    return JSON.stringify(value, refuseLoss);
  } catch (error) {
    throw createInputError(
      name,
      `it cannot be written as JSON: ${toReason(error)}`,
    );
  }
};

/** The value as it comes back from a store. So a test sees what production sees: a `Date` comes back as a text. */
export const toStored = (name: string, value: unknown): unknown => {
  const text = write(name, value);

  if (text === undefined) {
    throw createInputError(name, "it cannot be written as JSON");
  }

  if (UNSAVABLE.test(text)) {
    throw createInputError(
      name,
      "it has a zero character or half of an emoji, which no database takes",
    );
  }

  return JSON.parse(text);
};
