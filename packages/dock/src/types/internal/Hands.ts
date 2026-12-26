import type { Handles } from "src/types/internal/Handles";
import type { Patience } from "src/types/internal/Patience";

/** What a worker has: the handlers of the app, and what it does without one. */
export type Hands<Transaction> = {
  handles: Handles;
  patience: Patience<Transaction>;
};
