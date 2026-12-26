import { Effect, Exit } from "effect";
import type { Context } from "effect";

/** Opens a transaction, and keeps it open while the fiber works in it. So the work sees what the fiber sees, and is interrupted with it. */
export const createTransaction =
  <Transaction, Identifier>(
    open: (
      run: (transaction: Transaction) => Promise<unknown>,
    ) => Promise<unknown>,
    tx: Context.Service<Identifier, Transaction>,
  ) =>
  <Value, Error, Needed>(work: Effect.Effect<Value, Error, Needed>) =>
    Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const opened = Promise.withResolvers<Transaction>();
        const worked = Promise.withResolvers<boolean>();

        const given: Transaction[] = [];

        const committed = open(async (now) => {
          // The fiber works in the first one. A second one would be saved without its rows.
          if (given.push(now) > 1) {
            throw new Error(
              "The fiber saves only once, and this transaction was tried again.",
            );
          }

          opened.resolve(now);

          if (!(await worked.promise)) {
            throw new Error("The rows were not saved.");
          }
        });

        // It does not open when the job is no longer ours, or when the database is away.
        committed.catch(opened.reject);

        // Who waits for a connection may give up. When one comes after all, its transaction saves nothing.
        const now = yield* restore(Effect.promise(() => opened.promise)).pipe(
          Effect.onInterrupt(() => Effect.sync(() => worked.resolve(false))),
        );

        const exit = yield* Effect.exit(
          restore(Effect.provideService(work, tx, now)),
        );

        if (Exit.isFailure(exit)) {
          worked.resolve(false);
          yield* Effect.promise(() => Promise.allSettled([committed]));

          return yield* Effect.failCause(exit.cause);
        }

        worked.resolve(true);
        yield* Effect.promise(() => committed);

        return exit.value;
      }),
    );
