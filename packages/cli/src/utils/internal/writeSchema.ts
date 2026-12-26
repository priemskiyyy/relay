import type { Shape } from "src/types/internal/Shape";
import { listWords } from "src/utils/internal/listWords";

const toKey = (name: string) => {
  if (/^[a-z_$][\w$]*$/i.test(name)) {
    return name;
  }

  return JSON.stringify(name);
};

const writeFields = (
  { seen, fields }: NonNullable<Shape["objects"]>,
  indent: string,
) => {
  const inner = `${indent}  `;

  const lines = Array.from(fields, ([name, field]) => {
    const optional = field.seen < seen ? ".optional()" : "";
    const words = listWords(name, field);

    // Never a closed list: a new word of theirs would stop your jobs.
    const comment = words.length > 0 ? ` // so far: ${words.join(", ")}` : "";

    return `${inner}${toKey(name)}: ${writeSchema(field, inner)}${optional},${comment}`;
  });

  return `z.object({\n${lines.join("\n")}\n${indent}})`;
};

/** The schema in Zod that takes everything seen so far, and as little more as possible. */
export const writeSchema = (shape: Shape, indent = ""): string => {
  const { hasNull, hasNumber, hasBoolean, texts, items, objects } = shape;

  const kinds = [
    ...(texts.length > 0 ? ["z.string()"] : []),
    ...(hasNumber ? ["z.number()"] : []),
    ...(hasBoolean ? ["z.boolean()"] : []),
    ...(items === null ? [] : [`z.array(${writeSchema(items, indent)})`]),
    ...(objects === null ? [] : [writeFields(objects, indent)]),
  ];

  const [only, ...more] = kinds;

  if (only === undefined && hasNull) {
    return "z.null()";
  }

  if (only === undefined) {
    return "z.unknown()";
  }

  const kind = more.length === 0 ? only : `z.union([${kinds.join(", ")}])`;

  if (hasNull) {
    return `${kind}.nullable()`;
  }

  return kind;
};
