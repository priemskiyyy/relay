import type { Sender } from "src/types/Sender";
import { stripe } from "src/senders/stripe";
import { acme } from "src/utils/acme.fixture";
import { bare } from "src/utils/bare";
import { dock } from "src/utils/dock";
import { follow } from "src/utils/follow";
import { sender } from "src/utils/sender";
import { z } from "zod";

// What is wrong with a sender, and with what somebody wants to hear from it.

const secrets = ["a-long-secret"];
const invoice = z.object({ id: z.string(), total: z.number() });
const onlyId = z.object({ id: z.string() });

export const right: Sender[] = [
  stripe({ secrets }),
  stripe({ secrets, events: { "invoice.paid": invoice } }),
  // A thin event has a version before its name.
  stripe({
    secrets,
    events: { "v1.billing.meter.error_report_triggered": invoice },
  }),
  // Newer than this package.
  stripe({ secrets, names: ["brand.new"], events: { "brand.new": invoice } }),
  stripe({
    secrets,
    names: ["brand.new"],
    follow: {
      it: follow({
        on: ["brand.new", "customer.*"],
        data: onlyId,
        id: ({ id }) => id,
      }),
    },
  }),
  acme({
    secrets,
    follow: { all: follow({ on: ["*"], data: onlyId, id: () => null }) },
  }),
  // Without names of its own, a sender takes any.
  sender({
    proof: bare({ header: "x", as: "hex" }),
    read: () => [],
    write: () => ({ json: null }),
  })({ secrets, events: { anything: invoice } }),
];

stripe({
  secrets,
  // @ts-expect-error a name that they do not have would never come
  events: { "invoice.payed": invoice },
});

stripe({
  secrets,
  names: ["brand.new"],
  // @ts-expect-error a new name does not make the others right
  events: { "brand.new": invoice, "invoice.payed": invoice },
});

stripe({
  secrets,
  follow: {
    // @ts-expect-error a pattern that fits nothing
    customer: follow({ on: ["custmer.*"], data: onlyId, id: ({ id }) => id }),
  },
});

acme({
  secrets,
  // @ts-expect-error the names of a sender of your own are checked, too
  events: { "order.payed": invoice },
});

sender({
  proof: bare({ header: "x", as: "hex" }),
  read: () => [],
  write: () => ({ json: null }),
})({
  secrets,
  // @ts-expect-error the handlers have a place of this name
  events: { follow: invoice },
});

follow({
  on: ["invoice.paid"],
  data: invoice,
  // @ts-expect-error a number is no id
  id: ({ total }) => total,
});

follow({
  on: ["invoice.paid"],
  data: invoice,
  // @ts-expect-error `id` takes only what the schema reads
  id: ({ customer }) => customer,
});

// @ts-expect-error no secrets
stripe({ events: {} });

stripe({
  // @ts-expect-error the environment may not have it
  secrets: [process.env["STRIPE_WEBHOOK_SECRET"]],
});

// @ts-expect-error `write` is missing, so nobody could test it
sender({ proof: bare({ header: "x", as: "hex" }), read: () => [] });

const greeter = sender(({ word }: { word: string }) => ({
  proof: bare({ header: "x", as: "hex" }),
  read: () => [],
  write: () => ({ json: null }),
  greet: () => new Response(word),
}));

greeter({ secrets, word: "sesame" });

// @ts-expect-error it needs more than a secret
greeter({ secrets });

stripe({
  secrets,
  // @ts-expect-error a type of its own is no schema
  events: { "invoice.paid": { total: "number" } },
});

dock({
  // @ts-expect-error a call has this name
  again: stripe({ secrets }),
});

dock(
  { stripe: stripe({ secrets }) },
  {
    // @ts-expect-error no such unit
    again: "1 day",
  },
);
