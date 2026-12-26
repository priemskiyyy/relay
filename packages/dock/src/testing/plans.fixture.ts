import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { stripe } from "src/senders/stripe";
import { dock } from "src/utils/dock";
import { follow } from "src/utils/follow";
import { z } from "zod";

const secrets = ["a-long-secret"];
const subscription = z.object({ id: z.string(), status: z.string() });

const ignore = () => {};

/** The usual way: it saves what the event says. */
export const startBelieving = () => {
  const webhooks = dock(
    {
      stripe: stripe({
        secrets,
        events: {
          "customer.subscription.created": subscription,
          "customer.subscription.updated": subscription,
          "customer.subscription.deleted": subscription,
        },
      }),
    },
    { onReceive: ignore },
  );

  return simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
    world: () => ({ copy: { status: "none" } }),
    work: ({ copy }) => {
      const save = async ({ status }: { status: string }) => {
        copy.status = status;
      };

      return {
        webhooks: {
          stripe: {
            "customer.subscription.created": save,
            "customer.subscription.updated": save,
            "customer.subscription.deleted": save,
            missed: null,
          },
        },
      };
    },
  });
};

/** The way of Dock: it asks how it is now, and here it is canceled. */
export const startFollowing = () => {
  const webhooks = dock(
    {
      stripe: stripe({
        secrets,
        follow: {
          subscription: follow({
            on: ["customer.subscription.*"],
            data: subscription,
            id: ({ id }) => id,
          }),
        },
      }),
    },
    { onReceive: ignore },
  );

  return simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
    world: () => ({ copy: { status: "none" } }),
    work: ({ copy }) => ({
      webhooks: {
        stripe: {
          follow: {
            subscription: {
              look: async () => {
                copy.status = "canceled";
              },
              everyone: () => ["s_1"],
            },
          },
        },
      },
    }),
  });
};

type Sending = {
  receive: {
    webhooks: {
      stripe: (
        type:
          | "customer.subscription.created"
          | "customer.subscription.updated"
          | "customer.subscription.deleted",
        data: { id: string; status: string },
      ) => Promise<number[]>;
    };
  };
};

/** What Stripe says about one subscription, from its beginning to its end. */
export const events = {
  created: ({ receive }: Sending) =>
    receive.webhooks.stripe("customer.subscription.created", {
      id: "s_1",
      status: "trialing",
    }),
  paid: ({ receive }: Sending) =>
    receive.webhooks.stripe("customer.subscription.updated", {
      id: "s_1",
      status: "active",
    }),
  canceled: ({ receive }: Sending) =>
    receive.webhooks.stripe("customer.subscription.deleted", {
      id: "s_1",
      status: "canceled",
    }),
};

/** Our copy has to say what is true at the shop. */
export const check = ({ world }: { world: { copy: { status: string } } }) => {
  if (world.copy.status !== "canceled") {
    throw new Error(
      `Our copy says "${world.copy.status}", and the shop says "canceled".`,
    );
  }
};
