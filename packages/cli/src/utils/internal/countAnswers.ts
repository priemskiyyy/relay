import type { Delivered } from "src/types/internal/Delivered";

/** The word that Dock gives, or the status when something else answers. */
const toWord = ({ status, answer }: Delivered) => {
  if (status === null) {
    return "no answer";
  }

  return answer ?? `status ${status}`;
};

/** How often each answer came, the most frequent first. */
export const countAnswers = (all: Delivered[]) => {
  const counts = new Map<string, number>();

  for (const one of all) {
    const word = toWord(one);

    counts.set(word, (counts.get(word) ?? 0) + 1);
  }

  return Object.fromEntries(
    [...counts].toSorted(([, one], [, other]) => other - one),
  );
};
