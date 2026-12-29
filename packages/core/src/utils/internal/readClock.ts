import { is } from "@priemskiyyy/noon";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";

/** A time like "09:00", also when somebody wrote "9:00". */
export const readClock = (text: string) => {
  const clock = /^\d:/.test(text) ? `0${text}` : text;

  if (!is.clock(clock)) {
    throw createConfigurationError(
      `"${text}" is not a time of day. Write "09:00".`,
    );
  }

  return clock;
};
