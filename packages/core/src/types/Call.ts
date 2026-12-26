import type { Canceled } from "src/types/Canceled";
import type { Kept } from "src/types/Kept";
import type { List } from "src/types/List";
import type { Ordered } from "src/types/Ordered";
import type { OrderOptions } from "src/types/OrderOptions";

/**
 * How a job is ordered. Only a job with `unique` can be canceled, because nothing else says which one is meant.
 *
 * @example
 * ```ts
 * await jobs.photos.resize.many(photos, { tx });
 * ```
 */
export type Call<Input, IsUnique extends boolean, Transaction> = {
  (input: Input, options: OrderOptions<Transaction>): Promise<Ordered>;
  /** Many at once. They are taken in the order given here. */
  many: (
    inputs: List<Input>,
    options: OrderOptions<Transaction>,
  ) => Promise<Ordered[]>;
} & Kept &
  (true extends IsUnique
    ? {
        /** Only while it has not started. */
        cancel: (
          input: Input,
          options: { tx: Transaction | "none" },
        ) => Promise<Canceled>;
      }
    : unknown);
