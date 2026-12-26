import type { Whom } from "src/types/Whom";

/**
 * Something of theirs that you keep a copy of. Whatever they say about it, you look at it again. `follow` makes one.
 *
 * @example
 * ```ts
 * const customer: Follow = follow({ on: ["customer.*"], data, id });
 * ```
 */
export type Follow<
  Input = unknown,
  On extends string = string,
  Around = unknown,
> = {
  on: On[];
  /** Whether it reads what stands around the event, too. Then that is kept with an event that nobody can read. */
  hasEnvelope: boolean;
  /** Reads whom an event is about. */
  read: (data: unknown, envelope?: unknown) => Promise<Whom>;
  /** What such an event has in it. It stands only in the types, and tests send that. */
  types?: { input: Input; envelope: Around } | undefined;
};
