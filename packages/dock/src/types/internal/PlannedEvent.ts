import type { PartOrder } from "@priemskiyyy/relay";
import type { EventInfo } from "src/types/EventInfo";

/** What one event means here. */
export type PlannedEvent = {
  event: EventInfo;
  /** The event itself, when somebody listens to it. */
  own: PartOrder | null;
  /** The looks that it asks for, and what could not be read. */
  others: PartOrder[];
};
