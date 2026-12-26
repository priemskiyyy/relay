/** So many seconds after 1970 is the year 5138, and so many milliseconds is 1973. */
const MOST_SECONDS = 100_000_000_000;

const readNumber = (value: number) => {
  if (value < MOST_SECONDS) {
    return new Date(value * 1_000);
  }

  return new Date(value);
};

const readTime = (value: unknown) => {
  if (typeof value === "number") {
    return readNumber(value);
  }

  if (typeof value !== "string") {
    return null;
  }

  if (/^\d+$/.test(value)) {
    return readNumber(Number.parseInt(value, 10));
  }

  return new Date(value);
};

/**
 * A time as senders write it: a text, or the seconds or the milliseconds since 1970. `null` when it is none of them.
 *
 * @example
 * ```ts
 * const at = toDate(pick(json, "created"));
 * ```
 */
export const toDate = (value: unknown) => {
  const date = readTime(value);

  if (date === null || Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
};
