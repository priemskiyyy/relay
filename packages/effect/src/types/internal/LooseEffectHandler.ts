import type { EffectHandler } from "src/types/EffectHandler";

/** A handler without the types of its input and its needs. Only what the schema of the same job has read is given to it, and everything that all of them need. */
export type LooseEffectHandler<Transaction> = EffectHandler<
  unknown,
  Transaction,
  unknown
>;
