import type { When } from "src/types/internal/When";
import type { Weekday } from "src/types/Weekday";
import { getWallClock } from "src/utils/internal/getWallClock";
import { toMoment } from "src/utils/internal/toMoment";

const WEEKDAYS = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
} satisfies { [Day in Weekday]: number };

/** The first run after this moment, never the moment itself. */
export const getNextRun = (when: When, now: number) => {
  if (when.kind === "period") {
    return (Math.floor(now / when.length) + 1) * when.length;
  }

  const { day, time, zone } = when;
  const today = getWallClock(zone, now);

  const isWanted = (reading: number) =>
    day === "day" || new Date(reading).getUTCDay() === WEEKDAYS[day];

  const findRun = (daysAhead: number): number => {
    const reading = Date.UTC(
      today.year,
      today.month,
      today.day + daysAhead,
      time.hour,
      time.minute,
    );

    const moment = toMoment(zone, reading);

    if (isWanted(reading) && moment > now) {
      return moment;
    }

    return findRun(daysAhead + 1);
  };

  // From yesterday on: where the clocks skip the hour before midnight, a run of yesterday may still come today.
  return findRun(-1);
};
