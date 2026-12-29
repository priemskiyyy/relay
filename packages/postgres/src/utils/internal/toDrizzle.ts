import { sql } from "drizzle-orm";

/** Drizzle numbers the values of a question itself, so each `$1` becomes the value it stands for. One without a value is a part of a text, or a mistake that PostgreSQL finds. */
export const toDrizzle = (text: string, values: (string | number | null)[]) =>
  sql.join(
    text.split(/(\$\d+)/).map((part) => {
      const [, number] = /^\$(\d+)$/.exec(part) ?? [];
      const place = Number(number) - 1;

      if (place in values) {
        return sql`${values[place]}`;
      }

      return sql.raw(part);
    }),
  );
