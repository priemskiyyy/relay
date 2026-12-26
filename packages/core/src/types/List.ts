/**
 * One after the other: an array, also one that nobody may change, a set, or what a generator gives. A text is none, although it could be read letter by letter.
 *
 * @example
 * ```ts
 * const photos: List<{ id: string }> = new Set([{ id: "1" }]);
 * ```
 */
export type List<Item> = Iterable<Item> & object;
