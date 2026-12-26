/**
 * What an order says. `duplicate` means that the job is there already, and that this order is the same one.
 *
 * @example
 * ```ts
 * const { status }: Ordered = await jobs.billing.sendInvoice({ order }, { tx });
 * ```
 */
export type Ordered = { status: "queued" | "duplicate" };
