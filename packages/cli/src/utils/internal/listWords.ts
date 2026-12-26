import type { Shape } from "src/types/internal/Shape";

/** `past_due`, or `COLLABORATOR`: how a program writes a word. */
const WORD = /^(?:[a-z]+(?:_[a-z]+)*|[A-Z]+(?:_[A-Z]+)*)$/;

/** Fields whose words the sender has thought up. A login looks like such a word, too, and is somebody. */
const FIELDS = new Set([
  ...["status", "state", "type", "kind", "action", "reason", "mode", "role"],
  ...["currency", "interval", "category", "environment", "store", "result"],
  ...["outcome", "visibility"],
]);

/** `status`, `payment_status` and `paymentStatus` are all a status. */
const isTheirs = (field: string) =>
  FIELDS.has(
    field
      .split(/_|(?=[A-Z])/)
      .at(-1)
      ?.toLowerCase() ?? "",
  );

/** A few words that come again and again in the field with this name. They may be all there are, or not. */
export const listWords = (name: string, { texts }: Shape) => {
  const words = [...new Set(texts)].toSorted();
  const isRepeated = texts.length >= 4 && words.length * 2 <= texts.length;

  if (
    !isTheirs(name) ||
    !isRepeated ||
    !words.every((word) => WORD.test(word))
  ) {
    return [];
  }

  return words;
};
