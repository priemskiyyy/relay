import type { Job } from "src/types/Job";
import type { Part } from "src/types/Part";
import type { Schedule } from "src/types/Schedule";
import type { Send } from "src/types/Send";

/** Only where there is a part, somebody can send something. */
type PartsOf<T> = {
  [Name in keyof T]: T[Name] extends Job | Schedule
    ? never
    : T[Name] extends Part
      ? Name
      : [PartsOf<T[Name]>] extends [never]
        ? never
        : Name;
}[keyof T];

/**
 * Everybody who may send something to the parts of these jobs.
 *
 * @example
 * ```ts
 * const receive: Receive<typeof tree> = app.receive;
 * ```
 */
export type Receive<T> = {
  [Name in PartsOf<T>]: T[Name] extends Part<unknown, unknown, infer Sends>
    ? { [To in keyof Sends]: Send<Sends[To]> }
    : Receive<T[Name]>;
};
