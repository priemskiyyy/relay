import type { Duration, Retry } from "@priemskiyyy/relay";
import type { Note } from "src/types/Note";

/**
 * What `dock` takes besides the senders.
 *
 * @example
 * ```ts
 * const options: DockOptions = { again: "6h", keep: "30d", onReceive };
 * ```
 */
export type DockOptions<Name extends string = string> = {
  /** Hears of every webhook. Without it, `unavailable` and `found` are written to the console, and once an hour a refusal that may be your mistake. */
  onReceive?: (note: Note<Name>) => unknown;
  /** How often everybody who is followed is looked at again, and lost events are asked for. Once a day, if nobody says otherwise. */
  again?: Duration;
  /** How long an event is remembered after it is done, to know it again. It holds what they sent, also about people. A search for lost events goes back as far as this, and no further. 90 days, if nobody says otherwise, and at least a day. */
  keep?: Duration;
  /** The most bytes that one webhook may have. Dock stops reading there. If nobody says otherwise, as many as this sender sends, and a million when that is not known. */
  largest?: number;
  /** For your handlers: again 12 times in about 40 minutes, if nobody says otherwise. After that it is kept as failed, until somebody replays it. */
  retry?: Partial<Retry>;
  /** How long one try of a handler may take. */
  timeout?: Duration;
  /** The names that this had before, when you rename it. */
  was?: string[];
};
