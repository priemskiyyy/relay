import type { Duration } from "src/types/Duration";
import type { When } from "src/types/internal/When";
import type { Retry } from "src/types/Retry";
import type { Schedule } from "src/types/Schedule";
import type { ScheduleOptions } from "src/types/ScheduleOptions";
import type { Weekday } from "src/types/Weekday";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";
import { createRules } from "src/utils/internal/createRules";
import { getWallClock } from "src/utils/internal/getWallClock";
import { readClock } from "src/utils/internal/readClock";
import { readRun } from "src/utils/internal/readRun";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";

const ONE_HOUR = 3_600_000;

/** Half a minute. The next run comes soon, and is as good as another try. With more patience, many runs that failed would wait for the same service. */
const BRIEF = { times: 5, first: "1s", longest: "1m" } satisfies Retry;

type Clock = { at: `${number}:${number}`; zone: string };

const isDay = (period: "day" | Weekday | Duration): period is "day" | Weekday =>
  period.endsWith("day");

const assertZone = (zone: string) => {
  try {
    getWallClock(zone, 0);
  } catch (error) {
    throw createConfigurationError(
      `"${zone}" is not a time zone. Write "Europe/Berlin" or "UTC".`,
      { cause: error },
    );
  }
};

const toWhen = (
  period: "day" | Weekday | Duration,
  { at, zone }: Partial<Clock>,
): When => {
  if (!isDay(period)) {
    const length = toMilliseconds(period);

    if (length <= 0) {
      throw createConfigurationError(`every("${period}") would never stop.`);
    }

    return { kind: "period", length };
  }

  if (at === undefined || zone === undefined) {
    throw createConfigurationError(
      `every("${period}") needs a time and a zone.`,
    );
  }

  assertZone(zone);

  return { kind: "clock", day: period, time: readClock(at), zone };
};

/**
 * Work that nobody orders. Exactly one run waits, whatever the number of machines. When no machine was there at the time, the run that waited is done late, and once.
 *
 * @example
 * ```ts
 * export const cleanUp = every("10m");
 * export const remindUnpaid = every("day", { at: "09:00", zone: "Europe/Berlin" });
 * ```
 */
export function every<Period extends "day" | Weekday | Duration>(
  period: Period,
  ...options: Period extends Duration
    ? [options?: ScheduleOptions]
    : [options: Clock & ScheduleOptions]
): Schedule;

// Only a day has a time and a zone. The code checks it once more, for whoever writes no types.
export function every(
  period: "day" | Weekday | Duration,
  { at, zone, ...options }: Partial<Clock> & ScheduleOptions = {},
): Schedule {
  const when = toWhen(period, { ...(at && { at }), ...(zone && { zone }) });
  const isOften = when.kind === "period" && when.length < ONE_HOUR;

  return {
    "~relay": {
      type: "schedule",
      when,
      rules: createRules({
        ...options,
        ...(isOften && { usual: BRIEF }),
        until: "forever",
        atOnce: null,
        read: readRun,
      }),
    },
  };
}
