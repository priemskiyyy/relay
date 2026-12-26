/**
 * What came, before anybody believes it. `now` is the time in milliseconds at which it came.
 *
 * @example
 * ```ts
 * const delivery: Delivery = { headers: request.headers, body, now: Date.now() };
 * ```
 */
export type Delivery = { headers: Headers; body: string; now: number };
