import { is, ms } from "@priemskiyyy/noon";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";

/** A hundred years. A database has no time much later than that. */
const LONGEST = ms("36525d");

export const toMilliseconds = (duration: string) => {
  if (!is.duration(duration)) {
    throw createConfigurationError(
      `"${duration}" is not a duration. Write "10s", "5m" or "1h".`,
    );
  }

  const length = ms(duration);

  if (length > LONGEST) {
    throw createConfigurationError(
      `"${duration}" is longer than a hundred years.`,
    );
  }

  return length;
};
