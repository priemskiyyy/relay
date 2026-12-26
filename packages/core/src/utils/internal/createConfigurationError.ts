import { RelayError } from "src/utils/RelayError";

export const createConfigurationError = (
  message: string,
  options?: ErrorOptions,
) => new RelayError({ code: "INVALID_CONFIGURATION", message, ...options });
