/**
 * A transaction of Prisma, and never the client itself.
 *
 * The client can do all that a transaction can, so TypeScript would take it for one, and an order would be saved outside of every transaction. Only the client can disconnect.
 *
 * @example
 * ```ts
 * const placeOrder = async (tx: PrismaTransaction<Prisma.TransactionClient>) => {
 *   await jobs.billing.sendInvoice({ order }, { tx });
 * };
 * ```
 */
export type PrismaTransaction<Transaction> = Transaction & {
  $disconnect?: never;
};
