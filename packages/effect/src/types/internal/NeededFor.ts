/** An order needs the transaction, unless it says that it wants none. */
export type NeededFor<
  Tx extends "none" | undefined,
  Transaction,
> = Tx extends "none" ? never : Transaction;
