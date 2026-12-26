/**
 * Why Relay threw.
 *
 * - `INVALID_CONFIGURATION`: a job, a schedule or the tree cannot work as it is written.
 * - `INVALID_INPUT`: an order does not fit its schema, or would come back from the store as something else.
 * - `LOST_JOB`: `finish` came too late, and somebody else has the job. Nothing was saved.
 *
 * @example
 * ```ts
 * const code: RelayErrorCode = "INVALID_INPUT";
 * ```
 */
export type RelayErrorCode =
  "INVALID_CONFIGURATION" | "INVALID_INPUT" | "LOST_JOB";
