/**
 * What `cancel` says. Work that has started is not stopped.
 *
 * @example
 * ```ts
 * const { status }: Canceled = await jobs.billing.sendInvoice.cancel({ order }, { tx });
 * ```
 */
export type Canceled = { status: "canceled" | "too late" };
