import type { Call } from "src/types/Call";
import type { Job } from "src/types/Job";
import type { Kept } from "src/types/Kept";
import type { Ordered } from "src/types/Ordered";
import type { Part } from "src/types/Part";
import type { Schedule } from "src/types/Schedule";

/**
 * The same tree as the jobs, with a call for each of them.
 *
 * @example
 * ```ts
 * const jobs: Calls<typeof tree, Transaction> = relay.jobs;
 * ```
 */
export type Calls<T, Transaction> = T extends Schedule
  ? Kept & {
      /** One run right away, besides the ones that are planned. */
      now: () => Promise<Ordered>;
    }
  : T extends Job<infer Input, unknown, infer IsUnique>
    ? Call<Input, IsUnique, Transaction>
    : T extends Part<unknown, infer PartCalls>
      ? PartCalls & Kept
      : { [Name in keyof T]: Calls<T[Name], Transaction> };
