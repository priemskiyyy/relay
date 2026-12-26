import type { Context, Exit } from "effect";

/** What every handler of a worker is run with. */
export type Given<Transaction, Identifier> = {
  tx: Context.Service<Identifier, Transaction>;
  context: Context.Context<unknown>;
  /** Ends what nobody reads any more, once the worker has stopped. */
  closing: AbortSignal;
  /** The tries whose fibers are not over yet. */
  tries: Set<Promise<Exit.Exit<unknown, unknown>>>;
};
