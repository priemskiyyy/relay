/**
 * The items of a list. Empty when it is no list.
 *
 * @example
 * ```ts
 * const messages = toItems(pick(value, "messages")).map(readMessage);
 * ```
 */
export const toItems = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value;
};
