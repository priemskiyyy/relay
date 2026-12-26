import type { Duration } from "src/types/Duration";

/**
 * What a handler is given besides its input.
 *
 * @example
 * ```ts
 * const sendInvoice = async ({ order }: Input, { job, finish, fail }: Tools<Transaction>) => {
 *   const { customer } = (await db.order(order.id)) ?? fail("the order is gone");
 *
 *   await mail.send({ to: customer.email, key: job.id });
 *   await finish((tx) => db.markSent(tx, order.id));
 * };
 * ```
 */
export type Tools<Transaction> = {
  /** `id` is the same in every try. Give it to other services as their key, so that a second try does nothing twice. */
  job: { id: string; attempt: number; isLast: boolean };
  /** Aborted when the try takes too long. What goes on after that is no longer this job. */
  signal: AbortSignal;
  /** Saves your rows and the end of the job in one transaction. Both or neither. */
  finish: (save: (tx: Transaction) => Promise<unknown>) => Promise<void>;
  /** Not wrong, only too early: ends this try like a throw, and costs no retry. */
  later: (wait: Duration) => never;
  /** Trying again will not help: ends the job like a throw. It is kept, with the reason, until somebody replays or dismisses it. */
  fail: (reason: string) => never;
};
