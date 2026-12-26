import { CommandError } from "src/utils/internal/CommandError";

const UNITS: { [unit: string]: number } = {
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

const DAY = /^\d{4}-\d{2}-\d{2}(?=T.|$)/;

/** For JavaScript the 31st of February is a day in March. */
const isDay = (day: string) => {
  const date = new Date(day);

  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
};

const toMoment = (text: string, now: number) => {
  const [, amount = "", unit = ""] = /^(\d+)([mhd])$/.exec(text) ?? [];
  const length = UNITS[unit];

  if (length !== undefined) {
    return now - Number.parseInt(amount, 10) * length;
  }

  const [day] = DAY.exec(text) ?? [];

  if (day !== undefined && isDay(day)) {
    return Date.parse(text);
  }

  return Number.NaN;
};

/** `3d` ago, or a day like `2026-12-24`. */
export const readSince = (text: string, now: number) => {
  const moment = new Date(toMoment(text, now));

  if (Number.isNaN(moment.getTime()) || moment.getTime() > now) {
    throw new CommandError(`--since ${text} is no time that is over.`, {
      next: [
        "Say how long ago, like 3d or 12h, or from which day on, like 2026-12-24",
      ],
    });
  }

  return moment;
};
