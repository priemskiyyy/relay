import { every, job, Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import type { MemoryTransaction } from "@priemskiyyy/relay/testing";
import { Context, Effect } from "effect";
import { effect } from "src/utils/effect";
import { z } from "zod";

export class Transaction extends Context.Service<
  Transaction,
  MemoryTransaction
>()("Transaction") {}

export class Mail extends Context.Service<
  Mail,
  { send: (to: string) => Effect.Effect<void> }
>()("Mail") {}

export const shopJobs = {
  billing: {
    sendInvoice: job({
      input: z.object({ order: z.string() }),
      unique: { by: ({ order }) => order, until: "done" },
      retry: { times: 1, first: "1m" },
      timeout: "1m",
    }),
    remind: every("1h"),
  },
  resize: job({ input: z.object({ photo: z.coerce.number() }) }),
};

/** A shop with an empty store, and rows that roll back with its transactions. */
export const openShop = () => {
  const store = memory();
  const relay = new Relay({ store, jobs: shopJobs });
  const rows: string[] = [];

  const save = (row: string) =>
    Transaction.useSync((tx) => {
      rows.push(row);
      tx.undo.push(() => rows.pop());
    });

  /** Runs in a transaction, which is undone when the effect fails. */
  const inTransaction = <Value, Failure>(
    work: Effect.Effect<Value, Failure, Transaction>,
  ) =>
    store.transaction((tx) =>
      Effect.runPromise(Effect.provideService(work, Transaction, tx)),
    );

  return {
    store,
    relay,
    rows,
    save,
    inTransaction,
    ...effect(relay, { tx: Transaction }),
  };
};
