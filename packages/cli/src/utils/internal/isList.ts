/** A list, of which nobody knows yet what is in it. `Array.isArray` alone would call it `any`. */
export const isList = (value: unknown): value is unknown[] =>
  Array.isArray(value);
