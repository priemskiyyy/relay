import type { Duration } from "src/types/Duration";

/**
 * How often a job that failed is tried again. The wait starts with `first` and doubles each time up to `longest`. By chance it gets up to a quarter longer, so that jobs that failed together do not all come back together.
 *
 * @example
 * ```ts
 * const retry: Retry = { times: 5, first: "1s", longest: "1m" };
 * ```
 */
export type Retry = { times: number; first: Duration; longest: Duration };
