import type { App } from "src/types/App";

/**
 * What is attacked: `act` starts it, and `check` has to hold in the end, whatever went wrong between them.
 *
 * @example
 * ```ts
 * await app.attack({
 *   act: ({ jobs }) => jobs.billing.sendInvoice({ order }, { tx: "none" }),
 *   check: ({ world }) => expect(world.mail.sent.size).toBe(1),
 * });
 * ```
 */
export type Attack<T, Transaction, World> = {
  act: (app: App<T, Transaction, World>) => Promise<unknown>;
  check: (app: App<T, Transaction, World>) => unknown;
  /** How much may go wrong in one story. 2 without it. With as many as a job has tries, it is given up, and `check` has to allow that. */
  troubles?: number;
};
