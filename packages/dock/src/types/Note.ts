import type { Refusal } from "src/types/Refusal";

type Told = { id: string; type: string };

/**
 * What became of a webhook. Match it with ts-pattern, and end with `.exhaustive()`.
 *
 * - `queued`: it is in your database, and the sender may forget it.
 * - `duplicate`: it was there already.
 * - `ignored`: nobody wants it.
 * - `found`: it never came, and Dock found it because it asked. One is bad luck. More of them say that your address is switched off there.
 * - `refused`: it is not from them, or not readable.
 * - `unavailable`: your database did not take it. The sender will try again.
 *
 * @example
 * ```ts
 * const onReceive = (note: Note) => {
 *   if (note.answer === "found") {
 *     alarm(`${note.sender} never delivered ${note.event.id}`);
 *   }
 * };
 * ```
 */
export type Note<Name extends string = string> =
  | {
      answer: "queued" | "duplicate" | "ignored" | "found";
      sender: Name;
      event: Told;
    }
  | { answer: "refused"; sender: Name; reason: Refusal }
  | { answer: "unavailable"; sender: Name; error: unknown };
