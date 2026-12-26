import type { Duration } from "@priemskiyyy/relay";
import type { Note } from "src/types/Note";

/** What holds for all senders. */
export type DockPlace = {
  again: Duration;
  keep: Duration;
  /** `null` leaves it to the sender. */
  largest: number | null;
  /** Tells the app what became of a webhook. It never throws, whatever the app does with it. */
  tell: (note: Note) => void;
};
