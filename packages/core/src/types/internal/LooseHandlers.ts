import type { LooseHandler } from "src/types/internal/LooseHandler";

export type LooseHandlers<Transaction> = {
  [name: string]: LooseHandler<Transaction> | LooseHandlers<Transaction>;
};
