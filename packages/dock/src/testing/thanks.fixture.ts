import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { stripe } from "src/senders/stripe";
import { dock } from "src/utils/dock";
import { z } from "zod";

export const invoice = { id: "in_1" };

/** One mail for each event, and nothing that somebody could ask for later. */
export const startThanking = () => {
  const webhooks = dock(
    {
      stripe: stripe({
        secrets: ["a-long-secret"],
        events: { "invoice.paid": z.object({ id: z.string() }) },
      }),
    },
    { onReceive: () => {} },
  );

  return simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
    world: () => ({ thanked: new Array<string>() }),
    work: ({ thanked }) => ({
      webhooks: {
        stripe: {
          "invoice.paid": async (_, { event }) => {
            thanked.push(event.id);
          },
          missed: null,
        },
      },
    }),
  });
};

export const paid = ({ receive }: ReturnType<typeof startThanking>) =>
  receive.webhooks.stripe("invoice.paid", invoice);
