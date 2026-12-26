import { findLoss } from "src/utils/internal/findLoss";
import { toSavable } from "src/utils/internal/toSavable";

/** What comes from outside is not thrown away for one character that no database takes. */
export const toSavableValue = (value: unknown): unknown => {
  if (typeof value === "string") {
    return toSavable(value);
  }

  if (Array.isArray(value)) {
    return value.map(toSavableValue);
  }

  if (typeof value !== "object" || value === null) {
    return value;
  }

  // What says itself how it is stored, like a date. One that does not exist says `null`, and is refused when it is stored.
  if ("toJSON" in value && typeof value.toJSON === "function") {
    return toSavableValue(Reflect.apply(value.toJSON, value, [])) ?? value;
  }

  // It is refused with this reason when it is stored.
  if (findLoss(value) !== undefined) {
    return value;
  }

  const entries: [string, unknown][] = Object.entries(value);

  return Object.fromEntries(
    entries.map(([key, one]) => [toSavable(key), toSavableValue(one)]),
  );
};
