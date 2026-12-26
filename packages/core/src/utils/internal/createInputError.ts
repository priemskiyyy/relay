import { RelayError } from "src/utils/RelayError";

export const createInputError = (name: string, why: string) =>
  new RelayError({
    code: "INVALID_INPUT",
    message: `${name} was given a wrong input: ${why}`,
  });
