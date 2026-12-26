import type { EventStatus } from "src/types/internal/EventStatus";

/** One answer for many: new when one of them is, and known when there is one at all. */
export const summarize = (all: EventStatus[]): EventStatus => {
  if (all.includes("queued")) {
    return "queued";
  }

  if (all.includes("duplicate")) {
    return "duplicate";
  }

  return "ignored";
};
