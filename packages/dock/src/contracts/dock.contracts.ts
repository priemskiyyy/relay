import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { stripe } from "src/senders/stripe";
import { acme } from "src/utils/acme.fixture";
import { dock } from "src/utils/dock";
import { follow } from "src/utils/follow";
import { z } from "zod";

// What is wrong with the handlers, the doors, a test and a listener.

const secrets = ["a-long-secret"];
const invoice = z.object({ id: z.string(), total: z.number() });

const customer = follow({
  on: ["customer.subscription.*", "invoice.paid"],
  data: z.object({ customer: z.string() }),
  id: ({ customer: id }) => id,
});

const webhooks = dock({
  stripe: stripe({
    secrets,
    events: { "invoice.paid": invoice },
    follow: { customer },
  }),
  acme: acme({
    secrets,
    events: {
      "order.paid": z.object({
        number: z.string().transform((text) => text.length),
      }),
    },
  }),
});

const relay = new Relay({ store: memory(), jobs: { webhooks } });

const paid = async () => {};

const look = async ({ id }: { id: string }) => {
  id.at(0);
};

const both = { look, everyone: () => ["1"] };
const orders = { "order.paid": paid };

const billing = {
  "invoice.paid": paid,
  missed: null,
  follow: { customer: both },
};

relay.worker({
  webhooks: {
    stripe: {
      "invoice.paid": async (
        { total },
        { event: { type: name, at }, finish },
      ) => {
        total.toFixed();
        name satisfies "invoice.paid";
        at satisfies Date | null;
        await finish(async () => {});
      },
      missed: ({ since, types }) => {
        since.getTime();
        types satisfies "invoice.paid"[];

        return [];
      },
      follow: {
        customer: { look, everyone: async () => new Set(["1"]) },
      },
    },
    acme: {
      "order.paid": async ({ number }) => {
        number.toFixed();
      },
    },
  },
});

relay.worker({ webhooks: { stripe: billing, acme: orders } });

relay.worker({
  webhooks: {
    // @ts-expect-error `missed` is forgotten
    stripe: { "invoice.paid": paid, follow: billing.follow },
    acme: orders,
  },
});

relay.worker({
  webhooks: {
    // @ts-expect-error `everyone` is forgotten
    stripe: { ...billing, follow: { customer: { look } } },
    acme: orders,
  },
});

relay.worker({
  webhooks: {
    stripe: billing,
    // @ts-expect-error nobody does the event
    acme: {},
  },
});

// @ts-expect-error a sender without a handler
relay.worker({ webhooks: { stripe: billing } });

relay.worker({
  webhooks: {
    stripe: billing,
    acme: {
      ...orders,
      // @ts-expect-error nobody asks this sender for lost events, because it has no list of them
      missed: null,
    },
  },
});

relay.worker({
  webhooks: {
    stripe: {
      ...billing,
      follow: {
        customer: {
          look,
          // @ts-expect-error a number is no id
          everyone: () => [1],
        },
      },
    },
    acme: orders,
  },
});

relay.worker({
  webhooks: {
    stripe: {
      ...billing,
      // @ts-expect-error the first page is no list
      missed: async () => ({ data: [], has_more: true }),
    },
    acme: orders,
  },
});

relay.worker({
  webhooks: {
    stripe: {
      ...billing,
      // @ts-expect-error the total is a number
      "invoice.paid": async ({ total }: { total: string }) => {
        total.at(0);
      },
    },
    acme: orders,
  },
});

const { receive } = simulate(relay, {
  world: () => ({}),
  work: () => ({ webhooks: { stripe: billing, acme: orders } }),
});

export const sent = [
  // What a follower reads belongs to it as well.
  receive.webhooks.stripe("invoice.paid", { id: "1", total: 1, customer: "c" }),
  receive.webhooks.stripe("customer.subscription.updated", { customer: "c" }),
  // A test writes what the sender writes, and not what the schema makes of it.
  receive.webhooks.acme("order.paid", { number: "7" }),
  // @ts-expect-error nobody listens to it
  receive.webhooks.stripe("payout.paid", {}),
  // @ts-expect-error the total is a number
  receive.webhooks.stripe("invoice.paid", { id: "", total: "", customer: "" }),
  // @ts-expect-error the customer is missing
  receive.webhooks.stripe("customer.subscription.updated", {}),
  // @ts-expect-error no such sender
  receive.webhooks.paddle("order.paid", {}),
];

export const answers = [
  relay.jobs.webhooks.stripe(new Request("http://localhost")),
  relay.jobs.webhooks.again(),
  relay.jobs.webhooks.again({ since: new Date() }),
  // @ts-expect-error a date, and not a text
  relay.jobs.webhooks.again({ since: "2026-01-01" }),
  // @ts-expect-error no such sender
  relay.jobs.webhooks.paddle(new Request("http://localhost")),
  // @ts-expect-error the request itself, and not its body
  relay.jobs.webhooks.stripe("{}"),
];

dock(
  { stripe: stripe({ secrets }), acme: acme({ secrets }) },
  {
    onReceive: (note) => {
      note.sender satisfies "stripe" | "acme";

      // @ts-expect-error nobody has this name
      note.sender satisfies "stripe";

      if (note.answer === "refused") {
        note.reason satisfies string;
        // @ts-expect-error a refused one has no event, because nobody may believe it
        note.event.id.at(0);
      }
    },
  },
);
