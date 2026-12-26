import { createConfigurationError } from "src/utils/internal/createConfigurationError";

export const assertWholeNumber = (
  name: string,
  { value, least }: { value: number; least: number },
) => {
  if (!Number.isInteger(value) || value < least) {
    throw createConfigurationError(
      `${name} is ${value}. Write a whole number from ${least} up.`,
    );
  }
};
