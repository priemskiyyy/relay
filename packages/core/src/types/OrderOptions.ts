import type { Duration } from "src/types/Duration";

/**
 * How to order. `tx` is your transaction, or `"none"`. To forget it would be the most expensive mistake here, so it cannot be forgotten.
 *
 * @example
 * ```ts
 * await jobs.billing.sendInvoice({ order }, { tx: "none", in: "1h" });
 * ```
 */
export type OrderOptions<Transaction> = { tx: Transaction | "none" } & (
  | {
      /** Not before this moment. */
      at?: Date;
      in?: never;
    }
  | {
      at?: never;
      /** Not before this time has passed. */
      in?: Duration;
    }
);
