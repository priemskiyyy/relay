import type { StormStep } from "src/types/internal/StormStep";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";

const describeStep = (step: StormStep) => {
  if (step.kind === "send") {
    return step.name;
  }

  if (step.kind === "work") {
    return "(the workers do what is due)";
  }

  if (step.kind === "wait") {
    return `(${step.time} go by)`;
  }

  return assertUnreachable(step);
};

/** The story as somebody reads it who has to find the mistake. */
export const describeStorm = (names: string[], steps: StormStep[]) => {
  const came = steps.flatMap((step) => {
    if (step.kind !== "send") {
      return [];
    }

    return [step.name];
  });

  return [
    ...steps.map((step, at) => `  ${at + 1}. ${describeStep(step)}`),
    ...names.flatMap((name) => {
      if (came.includes(name)) {
        return [];
      }

      return [`  ${name} never came`];
    }),
  ].join("\n");
};
