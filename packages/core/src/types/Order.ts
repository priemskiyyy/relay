import type { Start } from "src/types/Start";

/**
 * One job, as a store is asked to keep it.
 *
 * @example
 * ```ts
 * const order: Order = {
 *   task: "billing.sendInvoice",
 *   was: [],
 *   key: "order-1",
 *   until: "forever",
 *   lane: "",
 *   input: { order: { id: "order-1" } },
 *   start: { kind: "now" },
 * };
 * ```
 */
export type Order = {
  task: string;
  /** Its names of before. What a store holds under them counts as this job. */
  was: string[];
  key: string | null;
  /** A number is a time in milliseconds, and begins when the job is done. */
  until: "started" | "done" | "forever" | number;
  lane: string;
  input: unknown;
  start: Start;
};
