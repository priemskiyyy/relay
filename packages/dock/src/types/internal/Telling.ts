import type { Duration } from "@priemskiyyy/relay";

/** One way in which the events may come. */
export type Telling = {
  order: string[];
  /** All of them came before a worker looked. */
  isTogether: boolean;
  wait: Duration;
};
