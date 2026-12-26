import type { Duration } from "src/types/Duration";
import type { Retry } from "src/types/Retry";

/**
 * What `every` takes besides the time.
 *
 * @example
 * ```ts
 * const options: ScheduleOptions = { retry: { times: 1 }, timeout: "5m" };
 * ```
 */
export type ScheduleOptions = {
  /** As for a job, if nobody says otherwise. A schedule with less than an hour between its runs is tried again only 5 times in half a minute, because its next run comes soon. */
  retry?: Partial<Retry>;
  timeout?: Duration;
  /** The names it had before. */
  was?: string[];
};
