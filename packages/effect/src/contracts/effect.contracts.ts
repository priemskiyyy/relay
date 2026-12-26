import { Context, Effect } from "effect";
import type { EffectHandlers } from "src/types/EffectHandlers";
import type { EffectOrderOptions } from "src/types/EffectOrderOptions";
import type { Needs } from "src/types/Needs";
import { effect } from "src/utils/effect";
import { Mail, openShop, shopJobs, Transaction } from "src/utils/shop.fixture";

const { relay, jobs, worker, transaction, save } = openShop();
const idle = () => Effect.void;
const resize = idle;

class Other extends Context.Service<Other, { rows: string[] }>()("Other") {}

const billing = {
  sendInvoice: ({ order }: { order: string }) =>
    Mail.use(({ send }) => send(order)),
  remind: ({ at }: { at: Date }) => Effect.log(at.toISOString()),
};

const quiet = { billing: { sendInvoice: idle, remind: idle }, resize };

type Equal<One, Two> = [One] extends [Two]
  ? [Two] extends [One]
    ? true
    : false
  : false;

const isTrue = <const Value extends true>(value: Value) => value;

/** What compiles, and with which needs. */
export const verifyEffect = () => {
  const work = { billing, resize };
  const program = Effect.scoped(worker(work, { only: ["billing"], atOnce: 4 }));

  isTrue<Equal<Needs<typeof work>, Mail>>(true);
  isTrue<Equal<Effect.Services<typeof program>, Mail>>(true);

  const order = jobs.billing.sendInvoice({ order: "1" });

  isTrue<Equal<Effect.Services<typeof order>, Transaction>>(true);

  const alone = jobs.billing.sendInvoice({ order: "1" }, { tx: "none" });

  isTrue<Equal<Effect.Services<typeof alone>, never>>(true);

  const saved = transaction(
    Effect.andThen(
      Mail.useSync(({ send }) => send),
      order,
    ),
  );

  isTrue<Equal<Effect.Services<typeof saved>, Mail>>(true);
  isTrue<Equal<Effect.Success<typeof saved>, Effect.Success<typeof order>>>(
    true,
  );

  jobs.resize.many(new Set([{ photo: 1 }]));
  jobs.resize.replay();
};

/** What does not compile. */
export const verifyMistakes = (photo: boolean) => {
  const alone: { tx: "none" } = { tx: "none" };
  const { cancel } = jobs.billing.sendInvoice;

  // @ts-expect-error nobody opened a transaction, and the order does not say that it wants none
  Effect.runPromise(jobs.resize({ photo: 1 }));

  // @ts-expect-error many need the transaction as well
  Effect.runPromise(jobs.resize.many([{ photo: 1 }]));

  // @ts-expect-error nothing was found, and that is not the same as all of them
  jobs.resize.replay([{ id: "1" }].find(({ id }) => id === "2")?.id);

  const found = [{ id: "1" }].find(({ id }) => id === "2");

  // @ts-expect-error nothing was found, and all of them would be dismissed
  const all = jobs.resize.dismiss(found?.id);

  // @ts-expect-error cancel needs the transaction as well
  Effect.runPromise(jobs.billing.sendInvoice.cancel({ order: "1" }));

  // @ts-expect-error the transaction is found in the context, and not given
  jobs.resize({ photo: 1 }, { tx: { undo: [] } });

  // @ts-expect-error an input of another job
  jobs.billing.sendInvoice({ photo: 1 });

  // @ts-expect-error a job without a key cannot be canceled
  jobs.resize.cancel({ photo: 1 });

  // @ts-expect-error it says that it wants no transaction, and then does not
  const forgotten: EffectOrderOptions<"none"> = { in: "1h" };

  // @ts-expect-error without a photo at hand this needs the transaction
  Effect.runPromise(jobs.resize({ photo: 1 }, { ...(photo && alone) }));

  // @ts-expect-error so does cancel
  Effect.runPromise(cancel({ order: "1" }, { ...(photo && alone) }));

  // @ts-expect-error either at or in
  jobs.resize({ photo: 1 }, { tx: "none", in: "1h", at: new Date() });

  // @ts-expect-error nobody provides the mail
  Effect.runPromise(Effect.scoped(worker({ billing, resize })));

  // @ts-expect-error the worker needs a scope, or nobody stops it
  Effect.runPromise(worker(quiet));

  // @ts-expect-error nobody does the resizing
  worker({ billing });

  // @ts-expect-error there is no such job
  worker({ billing, resize, rotate: idle });

  // @ts-expect-error there is no such job in this group
  worker({ billing: { ...billing, refund: idle }, resize });

  // @ts-expect-error a handler answers with an effect
  worker({ billing, resize: async () => {} });

  // @ts-expect-error the input has no such field
  worker({ billing, resize: ({ album }) => Effect.log(album) });

  // @ts-expect-error no such group
  worker({ billing, resize }, { only: ["bills"] });

  // @ts-expect-error a transaction of another database
  effect(relay, { tx: Other });

  const careless = { ...quiet, resize: () => save("1") };

  // @ts-expect-error outside of finish there is no transaction
  Effect.runPromise(Effect.scoped(worker(careless)));

  const work: EffectHandlers<typeof shopJobs, Transaction> = {
    // @ts-expect-error the type says that this work needs nothing, and it needs the mail
    billing,
    resize,
  };

  return { work, forgotten, all };
};
