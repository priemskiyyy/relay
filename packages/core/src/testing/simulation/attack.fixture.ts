import { memory } from "src/testing/memory";
import { simulate } from "src/testing/simulate";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { WorkOf } from "src/types/WorkOf";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { z } from "zod";

const relay = new Relay({
  store: memory(),
  jobs: {
    invoice: job({
      input: z.object({ id: z.string() }),
      unique: { by: ({ id }) => id, until: "forever" },
      retry: { times: 5, first: "10s" },
    }),
  },
});

/** A mail service that knows a key again, and a database whose rows are gone when their transaction is. */
const createWorld = () => {
  const mails = new Map<string, string>();
  const rows: string[] = [];

  return {
    mail: {
      send: async ({ key, to }: { key: string; to: string }) => {
        mails.set(key, to);
      },
      list: () => [...mails.values()],
    },
    db: {
      rows,
      find: async (id: string) => ({ id, to: "ada@shop.test" }),
      isSaved: async (id: string) => rows.includes(id),
      save: async (id: string, tx: MemoryTransaction | null) => {
        rows.push(id);
        tx?.undo.push(() => rows.pop());
      },
    },
  };
};

export type InvoiceWorld = ReturnType<typeof createWorld>;

/** Attacks a shop with this handler: whatever goes wrong, there has to be one mail and one row. It answers with the number of stories, or with the lines of the one that went wrong. */
export const attackInvoice = async (
  invoice: (world: InvoiceWorld) => WorkOf<typeof relay>["invoice"],
  { troubles }: { troubles?: number } = {},
) => {
  const app = simulate(relay, {
    world: createWorld,
    work: (world) => ({ invoice: invoice(world) }),
  });

  try {
    const { stories } = await app.attack({
      ...(troubles !== undefined && { troubles }),
      act: ({ jobs }) => jobs.invoice({ id: "o1" }, { tx: "none" }),
      check: ({ world: { mail, db } }) => {
        const seen = `${mail.list().length} mails, ${db.rows.length} rows`;

        if (seen !== "1 mails, 1 rows") {
          throw new Error(seen);
        }
      },
    });

    return `${stories} stories`;
  } catch (error) {
    if (error instanceof Error) {
      return error.message.split(/\n\s*/);
    }

    throw error;
  }
};
