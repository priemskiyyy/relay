/** What many values have looked like so far. One value can be a text here, and a number there. */
export type Shape = {
  seen: number;
  hasNull: boolean;
  hasNumber: boolean;
  hasBoolean: boolean;
  texts: string[];
  /** What is in the lists. */
  items: Shape | null;
  /** The fields of the objects, and in how many objects they were looked for. */
  objects: { seen: number; fields: Map<string, Shape> } | null;
};
