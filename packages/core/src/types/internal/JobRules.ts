import type { Reading } from "src/types/internal/Reading";
import type { Order } from "src/types/Order";

/** A job without its types, as the machinery uses it. Times are in milliseconds, and `text` is how somebody wrote them. */
export type JobRules = {
  read: (value: unknown) => Promise<Reading>;
  until: Order["until"];
  atOnce: number | null;
  retry: { times: number; first: number; longest: number };
  timeout: { length: number; text: string };
  was: string[];
};
