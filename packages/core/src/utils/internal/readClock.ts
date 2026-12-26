import { createConfigurationError } from "src/utils/internal/createConfigurationError";

/** The hour and the minute of a time like "09:00". */
export const readClock = (clock: string) => {
  const [, hour = "", minute = ""] =
    /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(clock) ?? [];

  if (hour === "") {
    throw createConfigurationError(
      `"${clock}" is not a time of day. Write "09:00".`,
    );
  }

  return {
    hour: Number.parseInt(hour, 10),
    minute: Number.parseInt(minute, 10),
  };
};
