import type { Duration } from "@priemskiyyy/relay";
import { ONE_HOUR } from "src/utils/constants/oneHour";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";

/** From when on Dock surely knows what was done. A search may take an hour, and until its end nothing of that may be forgotten. */
export const toHorizon = (keep: Duration, now: number) =>
  now - toMilliseconds(keep) + ONE_HOUR;
