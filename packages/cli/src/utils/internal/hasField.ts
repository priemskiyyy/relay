import type { Shape } from "src/types/internal/Shape";

/** Whether a field such as `card.brand` was ever seen, also in the items of a list. */
export const hasField = (shape: Shape, name: string): boolean => {
  const [first = "", ...rest] = name.split(".");
  const { items, objects } = shape;

  if (items !== null && hasField(items, name)) {
    return true;
  }

  const field = objects?.fields.get(first);

  if (field === undefined) {
    return false;
  }

  return rest.length === 0 || hasField(field, rest.join("."));
};
