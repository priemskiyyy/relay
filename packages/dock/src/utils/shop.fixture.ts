import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { stripe } from "src/senders/stripe";
import type { DockOptions } from "src/types/DockOptions";
import type { Note } from "src/types/Note";
import { dock } from "src/utils/dock";
import { follow } from "src/utils/follow";
import { z } from "zod";

type Listed = {
  id: string;
  type: string;
  created: number;
  data: { object: object };
};

type Setup = DockOptions & {
  /** `false` says that the app can live without lost events. */
  isSearched?: boolean;
  /** Whom the app keeps a copy of. */
  ids?: string[];
};

const customer = follow({
  on: ["customer.*", "invoice.paid"],
  data: z.object({ customer: z.string().optional() }),
  id: ({ customer: id }) => id ?? null,
});

/** An app with one sender: it is paid, and keeps a copy of its customers. `stripe` is theirs, as far as we need it: it lists its events, and may be down. */
export const createShop = ({
  isSearched = true,
  ids = ["cus_9"],
  ...options
}: Setup = {}) => {
  const notes: Note[] = [];
  const paid: { total: number; id: string }[] = [];
  const looks: string[] = [];
  const asked: { since: Date; types: string[] }[] = [];

  const theirs: { events: Listed[]; isDown: boolean } = {
    events: [],
    isDown: false,
  };

  const list = ({ since, types }: { since: Date; types: string[] }) => {
    asked.push({ since, types });

    if (theirs.isDown) {
      throw new Error("Stripe is down");
    }

    return theirs.events.filter(
      ({ created }) => created * 1_000 >= since.getTime(),
    );
  };

  const webhooks = dock(
    {
      stripe: stripe({
        secrets: ["a-long-secret"],
        events: {
          "invoice.paid": z.object({ id: z.string(), total: z.number() }),
        },
        follow: { customer },
      }),
    },
    { onReceive: (note) => notes.push(note), ...options },
  );

  const app = simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
    world: () => ({}),
    work: () => ({
      webhooks: {
        stripe: {
          "invoice.paid": async ({ total }, { event, fail }) => {
            if (total < 0) {
              fail("less than nothing");
            }

            paid.push({ total, id: event.id });
          },
          missed: isSearched ? list : null,
          follow: {
            customer: {
              look: async ({ id }) => {
                looks.push(id);
              },
              everyone: () => ids,
            },
          },
        },
      },
    }),
  });

  return { app, notes, paid, looks, asked, theirs };
};
