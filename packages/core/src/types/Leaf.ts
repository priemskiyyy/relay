/**
 * One thing that a part brings: the data its handler is given, and what the handler is told besides. `Sent` is the data as a sender writes it, when a schema makes something else of it.
 *
 * @example
 * ```ts
 * type Paid = Leaf<{ total: number }, { event: { id: string } }>;
 * ```
 */
export type Leaf<Data, Extra, Sent = Data> = {
  leaf: { data: Data; extra: Extra; sent: Sent };
};
