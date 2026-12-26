import { toFields } from "src/utils/toFields";

/**
 * The fields of something unknown without one of its places: what stands around the data of an event.
 *
 * @example
 * ```ts
 * const envelope = omit(json, "data", "object");
 * ```
 */
export const omit = (
  value: unknown,
  key: string,
  ...path: string[]
): { [field: string]: unknown } => {
  const { [key]: inside, ...rest } = toFields(value);
  const [next, ...more] = path;

  if (next === undefined || typeof inside !== "object" || inside === null) {
    return rest;
  }

  return { ...rest, [key]: omit(inside, next, ...more) };
};
