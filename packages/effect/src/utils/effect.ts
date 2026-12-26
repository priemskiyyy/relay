import type {
  Relay,
  StartOptions,
  Tree,
  Worker,
  WorkerOptions,
} from "@priemskiyyy/relay";
import { Effect } from "effect";
import type { Context, Exit, Scope } from "effect";
import type { EffectHandlers } from "src/types/EffectHandlers";
import type { Needs } from "src/types/Needs";
import type { NoOther } from "src/types/NoOther";
import { createEffectCalls } from "src/utils/internal/createEffectCalls";
import { createTransaction } from "src/utils/internal/createTransaction";
import { readContext } from "src/utils/internal/readContext";
import { toHandlers } from "src/utils/internal/toHandlers";

/**
 * The same jobs for Effect. `tx` is the service in which your transaction is found.
 *
 * @example
 * ```ts
 * class Transaction extends Context.Service<Transaction, Sql>()("Transaction") {}
 *
 * export const { jobs, transaction, worker } = effect(relay, { tx: Transaction });
 * ```
 */
export const effect = <const T extends Tree, Transaction, Identifier>(
  relay: Relay<T, Transaction>,
  { tx }: { tx: Context.Service<Identifier, Transaction> },
) => ({
  /** Order work: `yield* jobs.billing.sendInvoice({ order })`. */
  jobs: createEffectCalls(relay.tree, relay.jobs, tx),
  /** Runs an effect in a new transaction: your rows and your orders, both or neither. It is undone when the effect fails or is interrupted, but an interruption in the middle of the commit comes too late. */
  transaction: createTransaction<Transaction, Identifier>(
    (run) => relay["~relay"].store.transaction(run),
    tx,
  ),
  /** Works until its scope closes, and then waits for what is under way. */
  worker: <const Given extends EffectHandlers<T, Identifier, unknown>>(
    handlers: Given & NoOther<T, Given>,
    {
      around,
      onError,
      ...start
    }: WorkerOptions & StartOptions<keyof T & string> = {},
  ): Effect.Effect<
    Worker<keyof T & string>,
    never,
    Needs<Given> | Scope.Scope
  > =>
    Effect.gen(function* () {
      const context = yield* readContext<Needs<Given>>();
      const tries = new Set<Promise<Exit.Exit<unknown, unknown>>>();
      const closing = new AbortController();

      const worker = relay.worker(
        toHandlers<T, Transaction, Identifier>(relay.tree, handlers, {
          tx,
          context,
          tries,
          closing: closing.signal,
        }),
        { ...(around && { around }), ...(onError && { onError }) },
      );

      yield* Effect.acquireRelease(
        Effect.sync(() => worker.start(start)),
        () =>
          Effect.promise(async () => {
            await worker.stop();
            closing.abort();
            // One that took too long is over for Relay, and may still clean up with the services of this scope.
            await Promise.all(tries);
          }),
      );

      return worker;
    }),
});
