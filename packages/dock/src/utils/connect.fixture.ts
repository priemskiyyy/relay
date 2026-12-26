import { Relay } from "@priemskiyyy/relay";
import type { Handlers, StandardSchema } from "@priemskiyyy/relay";
import { simulate } from "@priemskiyyy/relay/testing";
import type { memory } from "@priemskiyyy/relay/testing";
import { stripe } from "src/senders/stripe";
import { dock } from "src/utils/dock";
import { z } from "zod";

type Listed = {
  id: string;
  type: string;
  created: number;
  account: string;
  data: { object: object };
};

/** An app that is paid for the accounts of others, as with Stripe Connect. Which one it is stands around the event, and it reads that with this schema. */
export const startConnect = (
  store: ReturnType<typeof memory>,
  envelope: StandardSchema,
) => {
  const done: { total: number; id: string; envelope: unknown }[] = [];
  const listed: Listed[] = [];

  const webhooks = dock({
    stripe: stripe({
      secrets: ["a-long-secret"],
      events: { "invoice.paid": z.object({ total: z.number() }) },
      envelope,
    }),
  });

  const relay = new Relay({ store, jobs: { webhooks } });

  const work: Handlers<{ webhooks: typeof webhooks }, unknown> = {
    webhooks: {
      stripe: {
        "invoice.paid": async ({ total }, { event }) => {
          done.push({ total, id: event.id, envelope: event.envelope });
        },
        missed: () => listed,
      },
    },
  };

  return {
    app: simulate(relay, { world: () => ({}), work: () => work }),
    jobs: relay.jobs.webhooks,
    worker: relay.worker(work),
    done,
    listed,
  };
};
