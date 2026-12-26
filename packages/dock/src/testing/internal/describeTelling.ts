import type { Telling } from "src/types/internal/Telling";

const toHow = ({ isTogether }: Telling) => {
  if (isTogether) {
    return ", all before the worker looked";
  }

  return "";
};

/** The story as somebody reads it who has to find the mistake. */
export const describeTelling = (names: string[], telling: Telling) =>
  [
    `They came like this${toHow(telling)}:`,
    ...telling.order.map((name, at) => `  ${at + 1}. ${name}`),
    ...names.flatMap((name) => {
      if (telling.order.includes(name)) {
        return [];
      }

      return [`  ${name} never came`];
    }),
  ].join("\n");
