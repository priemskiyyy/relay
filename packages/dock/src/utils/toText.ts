/**
 * A text that is not empty, or a whole number as text. `null` when it is neither.
 *
 * @example
 * ```ts
 * const id = toText(pick(json, "id"));
 * ```
 */
export const toText = (value: unknown) => {
  if (typeof value === "string" && value !== "") {
    return value;
  }

  if (typeof value === "number" && Number.isSafeInteger(value)) {
    return value.toString();
  }

  return null;
};
