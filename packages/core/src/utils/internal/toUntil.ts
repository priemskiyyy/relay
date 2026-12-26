import type { Until } from "src/types/Until";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";

export const toUntil = (until: Until) => {
  if (until === "started" || until === "done" || until === "forever") {
    return until;
  }

  return toMilliseconds(until);
};
