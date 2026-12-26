import type { Tools } from "src/types/Tools";

/** A handler without the type of its input. Only what the schema of the same job has read is given to it. */
export type LooseHandler<Transaction> = (
  input: unknown,
  tools: Tools<Transaction>,
) => Promise<void>;
