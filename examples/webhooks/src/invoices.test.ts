import { dock } from "@priemskiyyy/dock";
import { stripe } from "@priemskiyyy/dock/stripe";
import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { readSecret } from "src/readSecret";
import { expect, test } from "vitest";
import { z } from "zod";

const webhooks = dock({
  stripe: stripe({
    secrets: [readSecret("STRIPE_WEBHOOK_SECRET")],
    events: {
      "invoice.paid": z.object({ customer: z.string(), total: z.number() }),
    },
  }),
});

test("the first sample of the package", async () => {
  const relay = new Relay({ store: memory(), jobs: { webhooks } });

  const sent = new Map<string, string>();

  const send = async (to: string, { key }: { key: string }) => {
    sent.set(key, to);
  };

  const missed = null;

  const app = simulate(relay, {
    world: () => ({}),
    work: () => ({
      webhooks: {
        stripe: {
          "invoice.paid": async ({ customer }, { event }) => {
            await send(customer, { key: event.id });
          },
          missed,
        },
      },
    }),
  });

  await app.receive.webhooks.stripe("invoice.paid", {
    customer: "ada",
    total: 5,
  });

  await app.run();

  expect([...sent.values()]).toEqual(["ada"]);
});
