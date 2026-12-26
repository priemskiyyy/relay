import type { Handler } from "@priemskiyyy/relay";
import { Cause, Effect, Exit } from "effect";
import type { Given } from "src/types/internal/Given";
import type { LooseEffectHandler } from "src/types/internal/LooseEffectHandler";
import { createTransaction } from "src/utils/internal/createTransaction";
import { toError } from "src/utils/internal/toError";

/** One try is one fiber with a scope of its own. It is interrupted when the try takes too long, and stays in `tries` until it is really over. */
export const toHandler =
  <Transaction, Identifier>(
    handle: LooseEffectHandler<Identifier>,
    { tx, context, tries }: Given<Transaction, Identifier>,
  ): Handler<unknown, Transaction> =>
  async (input, tools) => {
    const save = createTransaction(tools.finish, tx);

    const work = handle(input, {
      ...tools,
      finish: (rows) => Effect.asVoid(save(rows)),
      later: (wait) => Effect.sync(() => tools.later(wait)),
      fail: (reason) => Effect.sync(() => tools.fail(reason)),
    });

    const running = Effect.runPromiseExitWith(context)(Effect.scoped(work), {
      signal: tools.signal,
    });

    tries.add(running);

    const exit = await running;

    tries.delete(running);

    if (Exit.isFailure(exit)) {
      throw toError(Cause.squash(exit.cause));
    }

    // The types allow it, because a handler may answer with anything.
    if (Effect.isEffect(exit.value)) {
      throw new Error(
        "The handler answered with an effect that nobody ran. Did you mean flatMap instead of map?",
      );
    }
  };
