/** The text without what no database takes: the zero character, and half of an emoji. */
export const toSavable = (text: string) =>
  text.replaceAll("\0", "\ufffd").toWellFormed();
