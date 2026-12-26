import type { Duration } from "@priemskiyyy/relay";
import type { Asked } from "src/types/internal/Asked";

/**
 * How to order. Without `tx` the order joins the transaction around it.
 *
 * @example
 * ```ts
 * yield* jobs.billing.sendInvoice({ order }, { tx: "none", in: "1h" });
 * ```
 */
export type EffectOrderOptions<Tx extends "none" | undefined> = Asked<Tx> &
  (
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
