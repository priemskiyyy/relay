import { RelayError } from "src/utils/RelayError";

export const createConfigurationError = (message: string) =>
  new RelayError({ code: "INVALID_CONFIGURATION", message });
