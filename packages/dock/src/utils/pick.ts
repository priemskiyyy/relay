/**
 * Reads one place of something unknown. `undefined` when it is not there.
 *
 * @example
 * ```ts
 * const customer = pick(json, "data", "object", "customer");
 * ```
 */
export const pick = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((found, key) => {
    if (
      typeof found !== "object" ||
      found === null ||
      !Object.hasOwn(found, key)
    ) {
      return undefined;
    }

    const next: unknown = Reflect.get(found, key);

    return next;
  }, value);
