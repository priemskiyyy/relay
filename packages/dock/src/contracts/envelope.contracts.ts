import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { stripe } from "src/senders/stripe";
import type { EventInfo } from "src/types/EventInfo";
import { acme } from "src/utils/acme.fixture";
import { dock } from "src/utils/dock";
import { follow } from "src/utils/follow";
import { z } from "zod";

// What stands around an event: who is told, and what a test has to say.

const secrets = ["a-long-secret"];
const onlyId = z.object({ id: z.string() });

// A text goes in and a number comes out, so nobody mixes up the two.
const account = z.object({
  account: z.string().transform((text) => text.length),
});

const customer = follow({
  on: ["customer.*"],
  data: onlyId,
  envelope: account,
  id: ({ id }, { account: of }) => `${of.toFixed()}/${id}`,
});

follow({
  on: ["customer.*"],
  data: onlyId,
  // @ts-expect-error nobody asked for what stands around it
  id: ({ id }, { account: of }) => `${of}/${id}`,
});

follow({
  on: ["customer.*"],
  data: onlyId,
  envelope: account,
  // @ts-expect-error the schema does not say this
  id: (_, { team }) => team,
});

const relay = new Relay({
  store: memory(),
  jobs: {
    webhooks: dock({
      stripe: stripe({
        secrets,
        envelope: account,
        events: { "invoice.paid": onlyId },
        follow: { customer },
      }),
      patient: stripe({
        secrets,
        envelope: z.object({ account: z.string().optional() }).optional(),
        events: { "invoice.paid": onlyId },
      }),
      // The same event is done, and one that is followed with a star. Only the second wants to know the account.
      star: stripe({
        secrets,
        events: { "invoice.paid": z.object({ total: z.number() }) },
        follow: {
          shop: follow({
            on: ["invoice.*"],
            data: onlyId,
            envelope: account,
            id: (_, { account: of }) => of.toFixed(),
          }),
        },
      }),
      // The handler and the look each want something else of it.
      apart: stripe({
        secrets,
        envelope: z.object({ livemode: z.boolean() }),
        events: { "invoice.paid": onlyId },
        follow: {
          shop: follow({
            on: ["invoice.*"],
            data: onlyId,
            envelope: account,
            id: (_, { account: of }) => of.toFixed(),
          }),
        },
      }),
      // Nobody handles it, and three follow it: one by its name, one with a star, and one that takes everything.
      thrice: stripe({
        secrets,
        follow: {
          invoice: follow({
            on: ["invoice.paid"],
            data: onlyId,
            id: ({ id }) => id,
          }),
          customer: follow({
            on: ["invoice.*"],
            data: z.object({ customer: z.string() }),
            id: (data) => data.customer,
          }),
          shop: follow({
            on: ["*"],
            data: z.unknown(),
            envelope: account,
            id: (_, { account: of }) => of.toFixed(),
          }),
        },
      }),
      acme: acme({
        secrets,
        events: { refund: onlyId },
        follow: {
          order: follow({
            on: ["order.paid"],
            data: onlyId,
            id: ({ id }) => id,
          }),
        },
      }),
    }),
  },
});

const everyone = () => [];

const look = async () => {};

const note = async (_: unknown, { event }: { event: EventInfo }) => {
  event.id.at(0);
};

/** A handler in a file of its own says what it needs. */
const pay = async (
  { id }: { id: string },
  {
    event: { type: name, envelope },
  }: { event: EventInfo<"invoice.paid"> & { envelope: { account: number } } },
) => {
  id.at(0);
  name satisfies "invoice.paid";
  envelope.account.toFixed();
};

const starred = {
  "invoice.paid": note,
  missed: null,
  follow: { shop: { look, everyone } },
};

const others = {
  patient: { "invoice.paid": note, missed: null },
  star: starred,
  apart: starred,
  thrice: {
    follow: {
      invoice: { look, everyone },
      customer: { look, everyone },
      shop: { look, everyone },
    },
  },
  acme: { refund: note, follow: { order: { look, everyone } } },
};

const mine = { missed: null, follow: { customer: { look, everyone } } };

relay.worker({
  webhooks: {
    stripe: { ...mine, "invoice.paid": pay },
    star: starred,
    apart: starred,
    thrice: others.thrice,
    patient: {
      missed: null,
      "invoice.paid": async (_, { event: { envelope } }) => {
        envelope?.account?.at(0);

        // @ts-expect-error it may be missing
        envelope.account?.at(0);
      },
    },
    acme: {
      refund: async (_, { event }) => {
        event.id.at(0);

        // @ts-expect-error nobody asked for what stands around it
        JSON.stringify(event.envelope);
      },
      follow: others.acme.follow,
    },
  },
});

relay.worker({
  webhooks: {
    ...others,
    stripe: {
      ...mine,
      // @ts-expect-error the schema makes a number of it
      "invoice.paid": async (
        _,
        { event: { envelope } }: { event: { envelope: { account: string } } },
      ) => {
        envelope.account.at(0);
      },
    },
  },
});

relay.worker({
  webhooks: {
    ...others,
    stripe: { ...mine, "invoice.paid": pay },
    acme: {
      // @ts-expect-error nobody asks this sender for what stands around its events
      refund: pay,
      follow: others.acme.follow,
    },
  },
});

export const send = async () => {
  const app = simulate(relay, {
    world: () => ({}),
    work: () => ({
      webhooks: { ...others, stripe: { ...mine, "invoice.paid": pay } },
    }),
  });

  const {
    stripe: from,
    patient,
    star,
    apart,
    thrice,
    acme: other,
  } = app.receive.webhooks;

  const id = { id: "1" };

  await from("invoice.paid", id, { event: { envelope: { account: "a" } } });

  await from("customer.updated", id, {
    event: { id: "evt_1", envelope: { account: "a" } },
    times: 2,
  });

  // @ts-expect-error your schema cannot live without it
  await from("invoice.paid", id);

  // @ts-expect-error your schema cannot live without it
  await from("invoice.paid", id, { event: { id: "evt_1" } });

  // @ts-expect-error whom it is about stands around it
  await from("customer.updated", id);

  // @ts-expect-error they send a text
  await from("invoice.paid", id, { event: { envelope: { account: 1 } } });

  const both = { id: "1", total: 5 };
  const about = { event: { envelope: { account: "a" } } };

  await star("invoice.paid", both, about);
  await star("invoice.voided", id, about);

  // @ts-expect-error the star wants to know whom it is about
  await star("invoice.paid", both);

  // @ts-expect-error and it reads the id
  await star("invoice.paid", { total: 5 }, about);

  // @ts-expect-error the handler reads the total
  await star("invoice.paid", id, about);

  await apart("invoice.paid", id, {
    event: { envelope: { livemode: true, account: "a" } },
  });
  await apart("invoice.voided", id, about);

  // @ts-expect-error the handler reads the mode
  await apart("invoice.paid", id, about);

  // @ts-expect-error and the look reads the account
  await apart("invoice.paid", id, { event: { envelope: { livemode: true } } });

  const followed = { id: "1", customer: "cus_1" };

  await thrice("invoice.paid", followed, about);
  await thrice("invoice.voided", { customer: "cus_1" }, about);
  await thrice("charge.failed", {}, about);

  // @ts-expect-error who follows it by its name reads the id
  await thrice("invoice.paid", { customer: "cus_1" }, about);

  // @ts-expect-error the star before a point reads the customer
  await thrice("invoice.paid", id, about);

  // @ts-expect-error and the one that takes everything reads the account
  await thrice("invoice.paid", followed);

  await patient("invoice.paid", id);
  await patient("invoice.paid", id, { event: { envelope: {} } });
  await other("refund", id, { event: { id: "1" } });

  // @ts-expect-error nobody would read it
  await other("refund", id, { event: { envelope: {} } });

  // @ts-expect-error and nobody would read this one
  await other("order.paid", id, { event: { envelope: {} } });
};

stripe({
  secrets,
  // @ts-expect-error a schema reads it, and not a list of names
  envelope: ["account"],
});
