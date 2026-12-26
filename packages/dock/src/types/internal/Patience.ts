import type { Tools } from "@priemskiyyy/relay";

/** What a worker does with a job that nobody here knows. */
export type Patience<Transaction> = {
  wait: (tools: Tools<Transaction>) => Promise<void>;
  giveUp: (tools: Tools<Transaction>, why: string) => Promise<never>;
};
