import { createRefusal } from "src/utils/internal/createRefusal";
import { refuseQuery } from "src/utils/internal/refuseQuery";

/** What opens a transaction inside of this one, and gives it to a function. */
const OPENERS = new Set<PropertyKey>(["savepoint", "transaction", "begin"]);

/** What a client sends at once, beside `query`. The rest is a query that is being built, and nothing happens before somebody waits for it. */
const SENDING = new Set<PropertyKey>([...OPENERS, "exec", "sql", "listen"]);

const OVER =
  "This transaction is over, so nothing can be read or written in it any more.";

/**
 * The same transaction, and a way to lock it. After that nobody can ask it anything, nor the ones that were opened inside of it.
 *
 * A `save` that took too long goes on, and does not know that nobody waits for it. With `pg`, postgres.js 3 and an older PGlite it could still write then, outside of every transaction or in that of somebody else.
 */
export const lockTransaction = <Transaction extends object>(
  transaction: Transaction,
) => {
  const state = { isOver: false, isRolledBack: false, partsAtWork: 0 };
  const refusal = createRefusal(OVER);

  /** Whoever forgot a question that is sent at once has to hear of it, and Node says so when a promise is rejected. */
  const refuse = (name: PropertyKey, values: unknown[]): unknown => {
    if (name === "query") {
      return refuseQuery(values, new Error(OVER));
    }

    if (SENDING.has(name)) {
      return Promise.reject(new Error(OVER));
    }

    return refusal;
  };

  const guard = <Guarded extends object>(guarded: Guarded): Guarded =>
    new Proxy(guarded, {
      get: (target, name): unknown => {
        // An `await` asks for this when work gives its transaction back.
        if (state.isOver && name === "then") {
          return undefined;
        }

        // With Drizzle, `query` is no method, and has a name for each table.
        if (state.isOver) {
          return new Proxy(refusal, {
            apply: (_, _self: unknown, values: unknown[]) =>
              refuse(name, values),
          });
        }

        const value: unknown = Reflect.get(target, name);

        if (typeof value !== "function") {
          return value;
        }

        // A method runs on the transaction itself, because one with private fields refuses anything else.
        return new Proxy(value, {
          apply: (method, _: unknown, values: unknown[]): unknown => {
            if (state.isOver) {
              return refuse(name, values);
            }

            if (name === "release") {
              throw new Error(
                "The connection of this transaction goes back to its pool by itself, so do not call `release`.",
              );
            }

            if (OPENERS.has(name)) {
              return open((guardWork): unknown =>
                Reflect.apply(method, target, values.map(guardWork)),
              );
            }

            if (name === "rollback" && Object.is(target, transaction)) {
              state.isRolledBack = true;
            }

            return Reflect.apply(method, target, values);
          },
        });
      },
      // The one of postgres.js is a function.
      apply: (target, self: unknown, values: unknown[]): unknown => {
        if (state.isOver || typeof target !== "function") {
          return refusal;
        }

        return Reflect.apply(target, self, values);
      },
    });

  /** Opens a transaction inside of this one. When its work ends too late, whoever opened it hears so, and the client hears nothing: it would say `rollback to` on a connection that belongs to somebody else by then. */
  const open = (begin: (guardWork: (work: unknown) => unknown) => unknown) => {
    const late = Promise.withResolvers<never>();

    const guardWork = (work: unknown) => {
      if (typeof work !== "function") {
        return work;
      }

      state.partsAtWork += 1;

      return async (inner: object): Promise<unknown> => {
        try {
          const answer: unknown = Reflect.apply(work, undefined, [
            guard(inner),
          ]);

          // With postgres.js it may be a list of queries.
          return await (Array.isArray(answer) ? Promise.all(answer) : answer);
        } finally {
          state.partsAtWork -= 1;

          if (state.isOver) {
            late.reject(new Error(OVER));
            await new Promise(() => {});
          }
        }
      };
    };

    const opened = Promise.race([begin(guardWork), late.promise]);

    // Its transaction has failed, and said why. When nobody waits for this part any more, its error would end the process.
    late.promise.catch(() => Promise.allSettled([opened]));

    return opened;
  };

  /** In both cases the client says that all is well, and the job would be done without its rows. */
  const assertWhole = () => {
    if (state.isRolledBack) {
      throw new Error(
        "Nothing was saved, because somebody called `rollback`. Throw an error instead, and nothing is saved either.",
      );
    }

    if (state.partsAtWork > 0) {
      throw new Error(
        "Nothing was saved, because a part of this transaction was still at work when it ended. Wait for every part that you open.",
      );
    }
  };

  return {
    transaction: guard(transaction),
    lock: () => {
      state.isOver = true;
    },
    assertWhole,
  };
};
