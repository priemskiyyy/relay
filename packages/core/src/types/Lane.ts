/**
 * Who shares the queue. Lanes take turns, so one customer with a million jobs does not stop the others. `atOnce` limits how many jobs of one lane run together.
 *
 * @example
 * ```ts
 * const lane: Lane<{ album: { id: string } }> = {
 *   by: ({ album }) => album.id,
 *   atOnce: 2,
 * };
 * ```
 */
export type Lane<Output> = { by: (input: Output) => string; atOnce?: number };
