import { createConfigurationError } from "src/utils/internal/createConfigurationError";

const UNITS = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** A hundred years. A database has no time much later than that. */
const LONGEST = 36_525 * UNITS.d;

const isUnit = (text: string): text is keyof typeof UNITS =>
  Object.hasOwn(UNITS, text);

export const toMilliseconds = (duration: string) => {
  const [, value = "", unit = ""] =
    /^(\d+(?:\.\d+)?)([a-z]+)$/.exec(duration) ?? [];

  if (!isUnit(unit)) {
    throw createConfigurationError(
      `"${duration}" is not a duration. Write "10s", "5m" or "1h".`,
    );
  }

  const length = Number.parseFloat(value) * UNITS[unit];

  if (length > LONGEST) {
    throw createConfigurationError(
      `"${duration}" is longer than a hundred years.`,
    );
  }

  return length;
};
