/**
 * The fields of an object, to write them into another one. Empty when it is no object.
 *
 * @example
 * ```ts
 * const json = { id, type, ...toFields(data) };
 * ```
 */
export const toFields = (value: unknown): { [field: string]: unknown } => {
  if (typeof value !== "object" || value === null) {
    return {};
  }

  return { ...value };
};
