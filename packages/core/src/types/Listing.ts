/**
 * One thing that a part asks for, and no job: a function that answers with many. A list, a cursor and page after page all fit.
 *
 * @example
 * ```ts
 * type Everyone = Listing<{ topic: string }, string>;
 * ```
 */
export type Listing<Given, Item> = { listing: { given: Given; item: Item } };
