import type { Disproof } from "src/types/Disproof";

const describe = (answer: Disproof | null) => {
  if (answer === null) {
    return "is taken";
  }

  return `is refused as "${answer}"`;
};

/** Throws when a sender says something else about one request, and tells what it says. */
export const assertAnswer = (
  answer: Disproof | null,
  { what, right }: { what: string; right: Disproof | null },
) => {
  if (answer === right) {
    return;
  }

  const wrong = `${what} ${describe(answer)}.`;

  throw new Error(right === null ? wrong : `${wrong} It has to be "${right}".`);
};
