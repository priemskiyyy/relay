import type { Duration } from "src/types/Duration";
import type { Until } from "src/types/Until";

/**
 * What a part asks Relay to keep, for one of its own jobs.
 *
 * @example
 * ```ts
 * const order: PartOrder = {
 *   job: "follow",
 *   input: { id: "cus_1" },
 *   key: "stripe:cus_1",
 *   until: "started",
 *   lane: "stripe:cus_1",
 * };
 * ```
 */
export type PartOrder = {
  /** Its name inside of the part. `""` is the part itself. */
  job: string;
  input: unknown;
  key: string | null;
  until: Until;
  lane: string;
  /** Not now, but after this time. */
  in?: Duration;
};
