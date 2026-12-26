import type { Order } from "src/types/Order";

/** An order of a history. `wait` is in milliseconds, and null for right now. */
export type StepOrder = {
  task: string;
  was: string[];
  key: string | null;
  until: Order["until"];
  lane: string;
  wait: number | null;
};
