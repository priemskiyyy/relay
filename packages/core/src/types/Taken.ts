/**
 * A job that a worker holds. `turn` counts how often it was taken, so that an end from a turn before is known and ignored.
 *
 * @example
 * ```ts
 * const { taken }: { taken: Taken[] } = await store.take({ task, limit: 1, lease: 35_000, most: 6, perLane: null });
 * ```
 */
export type Taken = {
  id: string;
  task: string;
  key: string | null;
  lane: string;
  input: unknown;
  attempt: number;
  turn: number;
};
