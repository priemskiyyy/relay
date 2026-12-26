import { Relay } from "@priemskiyyy/relay";
import type { memory } from "@priemskiyyy/relay/testing";
import { acme } from "src/utils/acme.fixture";
import { createRequest } from "src/utils/createRequest.fixture";
import { dock } from "src/utils/dock";
import { follow } from "src/utils/follow";
import { z } from "zod";

const onlyId = z.object({ id: z.string() });

/** One version of an app, on a store that it shares with others. It wants refunds, and follows orders with this schema. */
export const startVersion = (
  store: ReturnType<typeof memory>,
  schema: z.ZodType<{ id: string | number }>,
) => {
  const looks: string[] = [];
  const refunds: string[] = [];

  const sender = acme({
    secrets: ["a-long-secret"],
    events: { refund: onlyId },
    follow: {
      order: follow({
        on: ["order.paid"],
        data: schema,
        id: ({ id }) => `${id}`,
      }),
    },
  });

  const relay = new Relay({
    store,
    jobs: { webhooks: dock({ acme: sender }) },
  });

  const { webhooks } = relay.jobs;

  return {
    looks,
    refunds,
    jobs: webhooks,
    worker: relay.worker({
      webhooks: {
        acme: {
          refund: async ({ id }) => {
            refunds.push(id);
          },
          follow: {
            order: {
              look: async ({ id }) => {
                looks.push(id);
              },
              everyone: () => [],
            },
          },
        },
      },
    }),
    /** What they send, through the door. */
    receive: async (type: string, data: { id: string }) => {
      const draft = { id: `evt_${data.id}`, type, at: new Date(), data };
      const { json } = sender.spec.write(draft);
      const { status } = await webhooks.acme(await createRequest(sender, json));

      return status;
    },
  };
};
