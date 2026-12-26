import { Cause, Effect, Exit } from "effect";
import type { Given } from "src/types/internal/Given";
import type { LooseEffectList } from "src/types/internal/LooseEffectList";
import { toError } from "src/utils/internal/toError";

/**
 * What a part asks for and is no job. The effect runs when somebody begins to read, so that one that is cursor and promise at once, like a list of Stripe, is never waited for by mistake.
 */
export const toList = <Transaction, Identifier>(
  list: LooseEffectList,
  { context, tries, closing }: Given<Transaction, Identifier>,
) =>
  async function* (asked: unknown) {
    const running = Effect.runPromiseExitWith(context)(list(asked), {
      signal: closing,
    });

    tries.add(running);

    const exit = await running;

    tries.delete(running);

    if (Exit.isFailure(exit)) {
      throw toError(Cause.squash(exit.cause));
    }

    // Every text is a list of its letters, and nobody means that.
    if (typeof exit.value === "string") {
      throw new Error("a list was asked for, and the answer is a text.");
    }

    yield* exit.value;
  };
