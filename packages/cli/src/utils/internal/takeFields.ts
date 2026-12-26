import { isList } from "src/utils/internal/isList";
import { isObject } from "src/utils/internal/isObject";

/** Only the fields that somebody named, such as `customer` and `card.brand`. In a list it takes them of each item. */
export const takeFields = (value: unknown, names: string[]): unknown => {
  if (isList(value)) {
    return value.map((item) => takeFields(item, names));
  }

  if (!isObject(value)) {
    return value;
  }

  const inner = new Map<string, string[]>();

  for (const name of names) {
    const [first = "", ...rest] = name.split(".");
    const below = rest.length > 0 ? [rest.join(".")] : [];

    inner.set(first, [...(inner.get(first) ?? []), ...below]);
  }

  return Object.fromEntries(
    Array.from(inner).flatMap(([name, below]) => {
      if (!Object.hasOwn(value, name)) {
        return [];
      }

      const field = value[name];

      return [[name, below.length > 0 ? takeFields(field, below) : field]];
    }),
  );
};
