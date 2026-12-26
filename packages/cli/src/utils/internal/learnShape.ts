import type { Shape } from "src/types/internal/Shape";
import { createShape } from "src/utils/internal/createShape";
import { isList } from "src/utils/internal/isList";
import { isObject } from "src/utils/internal/isObject";

/** Adds what one more value looks like. */
export const learnShape = (shape: Shape, value: unknown) => {
  shape.seen += 1;

  if (value === null) {
    shape.hasNull = true;
  }

  if (typeof value === "number") {
    shape.hasNumber = true;
  }

  if (typeof value === "boolean") {
    shape.hasBoolean = true;
  }

  if (typeof value === "string") {
    shape.texts.push(value);
  }

  if (isList(value)) {
    const items = shape.items ?? createShape();

    shape.items = items;

    for (const item of value) {
      learnShape(items, item);
    }
  }

  if (!isObject(value)) {
    return;
  }

  const fields = new Map<string, Shape>();
  const objects = shape.objects ?? { seen: 0, fields };

  objects.seen += 1;
  shape.objects = objects;

  // Without its type, `any` would come out of here.
  const inside: [string, unknown][] = Object.entries(value);

  for (const [name, inner] of inside) {
    const field = objects.fields.get(name) ?? createShape();

    objects.fields.set(name, field);
    learnShape(field, inner);
  }
};
