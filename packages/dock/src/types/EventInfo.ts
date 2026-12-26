/**
 * What a handler is told about its event, besides its data. `id` is the same however often it comes: give it to other services as their key.
 *
 * @example
 * ```ts
 * const thank = async ({ customer }: Invoice, { event }: { event: EventInfo<"invoice.paid"> }) => {
 *   await mail.send({ to: customer, key: event.id });
 * };
 * ```
 *
 * With `envelope` at the sender, it also has what stands around the event: `EventInfo<"invoice.paid"> & { envelope: { account: string } }`.
 */
export type EventInfo<Type extends PropertyKey = string> = {
  id: string;
  type: Type;
  /** When it happened there, if they say so. Never sort by it. */
  at: Date | null;
};
