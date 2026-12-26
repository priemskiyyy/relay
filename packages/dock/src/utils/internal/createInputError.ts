import { RelayError } from "@priemskiyyy/relay";

export const createInputError = (message: string) =>
  new RelayError({ code: "INVALID_INPUT", message: `dock: ${message}` });
