import { getWallClock } from "src/utils/internal/getWallClock";

const DAY = 86_400_000;

/** The moment at which a clock on the wall shows this. When the clocks go back, the first of the two. When they go forward and skip it, as much later as they skip. */
export const toMoment = (zone: string, reading: number) => {
  const offsets = [reading - DAY, reading + DAY].map((moment) => {
    const wholeSeconds = Math.floor(moment / 1_000) * 1_000;

    return getWallClock(zone, moment).reading - wholeSeconds;
  });

  const moments = offsets.flatMap((offset) => {
    const moment = reading - offset;

    if (getWallClock(zone, moment).reading !== reading) {
      return [];
    }

    return [moment];
  });

  if (moments.length === 0) {
    return reading - Math.min(...offsets);
  }

  return Math.min(...moments);
};
