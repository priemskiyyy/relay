import { noon } from "@priemskiyyy/noon";
import type { When } from "src/types/internal/When";

/** The first run after this moment, never the moment itself. */
export const getNextRun = (when: When, now: number) => {
  if (when.kind === "period") {
    return (Math.floor(now / when.length) + 1) * when.length;
  }

  const { day, time, zone } = when;
  const place = noon(zone, { now: () => now });

  if (day === "day") {
    return place.next(time).getTime();
  }

  return place.next(time, { on: day }).getTime();
};
