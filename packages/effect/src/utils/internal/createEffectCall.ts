import type { Call, List, OrderOptions } from "@priemskiyyy/relay";
import { Effect } from "effect";
import type { Context } from "effect";
import type { EffectOrderOptions } from "src/types/EffectOrderOptions";
import { createEffectKept } from "src/utils/internal/createEffectKept";

type Options = EffectOrderOptions<"none" | undefined>;

/** An order in the transaction of the fiber, or in none when the options say so. */
export const createEffectCall = <Transaction, Identifier>(
  call: Call<unknown, true, Transaction>,
  tx: Context.Service<Identifier, Transaction>,
) => {
  const order = <Answer>(
    { tx: asked, ...when }: Options,
    ask: (options: OrderOptions<Transaction>) => Promise<Answer>,
  ) => {
    // A fiber that is interrupted waits for its order. Otherwise its transaction could be over before the order arrives there, and the order would stay without it.
    const send = (now: Transaction | "none") =>
      Effect.uninterruptible(Effect.promise(() => ask({ ...when, tx: now })));

    if (asked === "none") {
      return send("none");
    }

    return tx.use(send);
  };

  return Object.assign(
    (input: unknown, options: Options = {}) =>
      order(options, (asked) => call(input, asked)),
    {
      many: (inputs: List<unknown>, options: Options = {}) => {
        // An effect may run again, and a generator gives what it has only once.
        const all = [...inputs];

        return order(options, (asked) => call.many(all, asked));
      },
      cancel: (input: unknown, options: { tx?: "none" | undefined } = {}) =>
        order(options, ({ tx: now }) => call.cancel(input, { tx: now })),
      ...createEffectKept(call),
    },
  );
};
