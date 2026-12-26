import { RelayError } from "@priemskiyyy/relay";

export const createConfigurationError = (message: string) =>
  new RelayError({
    code: "INVALID_CONFIGURATION",
    message: `dock: ${message}`,
  });
