/** Whether something can be asked for more, and is not only data. A list, a map or a date is data, although it has methods. */
export const isService = (
  value: unknown,
  seen = new Set<unknown>(),
): value is object => {
  if (typeof value === "function") {
    return true;
  }

  if (typeof value !== "object" || value === null || seen.has(value)) {
    return false;
  }

  if (Symbol.asyncIterator in value) {
    return true;
  }

  if (Object.prototype.toString.call(value) !== "[object Object]") {
    return false;
  }

  const parent = Reflect.getPrototypeOf(value);

  // An instance of a class has its methods there.
  if (parent !== null && parent !== Object.prototype) {
    return true;
  }

  seen.add(value);

  const inside: unknown[] = Object.values(value);

  return inside.some((one) => isService(one, seen));
};
