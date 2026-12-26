export const isFunction = (
  value: unknown,
): value is (...given: unknown[]) => unknown => typeof value === "function";
