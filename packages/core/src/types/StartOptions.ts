import type { Duration } from "src/types/Duration";
import type { List } from "src/types/List";

/**
 * Which part of the work a machine does, and how much at once.
 *
 * @example
 * ```ts
 * worker.start({ only: ["photos"], atOnce: 4 });
 * ```
 */
export type StartOptions<Group extends string> = {
  /** Only these groups. The others need a machine too, or their jobs wait. */
  only?: List<Group>;
  /** How many jobs run at the same time on this machine. 10, if nobody says otherwise. */
  atOnce?: number;
  /** How long to wait before looking again when nothing was due. 200 milliseconds, if nobody says otherwise. */
  look?: Duration;
};
