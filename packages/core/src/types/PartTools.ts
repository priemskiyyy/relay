import type { Ordered } from "src/types/Ordered";
import type { PartOrder } from "src/types/PartOrder";

/**
 * What Relay gives to a part: the store, without the store.
 *
 * @example
 * ```ts
 * const { add }: PartTools<Transaction> = tools;
 *
 * await add([{ job: "", input, key: id, until: "forever", lane: "" }], { tx: "none" });
 * ```
 */
export type PartTools<Transaction> = {
  /** All of them or none, with an answer for each. */
  add: (
    orders: PartOrder[],
    options: { tx: Transaction | "none" },
  ) => Promise<Ordered[]>;
  /** The time of the store in milliseconds. */
  now: () => Promise<number>;
};
