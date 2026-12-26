import { Relay } from "@priemskiyyy/relay";
import type { memory } from "@priemskiyyy/relay/testing";
import { stripe } from "src/senders/stripe";
import type { Note } from "src/types/Note";
import { acme } from "src/utils/acme.fixture";
import { dock } from "src/utils/dock";
import { z } from "zod";

const secrets = ["a-long-secret"];
const anything = z.unknown();
const paid = { "invoice.paid": anything };

type Asked = { since: Date; types: string[] };

/** Three versions of one app, on a store that they share. The first knows no Stripe, the second is paid, and the third welcomes customers, too. */
export const startShop = (store: ReturnType<typeof memory>) => {
  const asked: Asked[] = [];
  const done: string[] = [];
  const notes: Note[] = [];
  const listed: { id: string; type: string; created: number }[] = [];

  const other = acme({ secrets, events: { refund: anything } });

  const refund = async () => {};

  const options = { onReceive: (note: Note) => notes.push(note) };

  const missed = ({ since, types }: Asked) => {
    asked.push({ since, types });

    return listed.filter(({ type }) => types.includes(type));
  };

  const handle = async (_: unknown, { event }: { event: { id: string } }) => {
    done.push(event.id);
  };

  const first = new Relay({
    store,
    jobs: { webhooks: dock({ acme: other }, options) },
  });

  const second = new Relay({
    store,
    jobs: {
      webhooks: dock(
        { acme: other, stripe: stripe({ secrets, events: paid }) },
        options,
      ),
    },
  });

  const third = new Relay({
    store,
    jobs: {
      webhooks: dock(
        {
          acme: other,
          stripe: stripe({
            secrets,
            events: { ...paid, "customer.created": anything },
          }),
        },
        options,
      ),
    },
  });

  return {
    asked,
    done,
    notes,
    listed,
    first: {
      jobs: first.jobs.webhooks,
      worker: first.worker({ webhooks: { acme: { refund } } }),
    },
    second: {
      jobs: second.jobs.webhooks,
      worker: second.worker({
        webhooks: {
          acme: { refund },
          stripe: { "invoice.paid": handle, missed },
        },
      }),
    },
    third: {
      jobs: third.jobs.webhooks,
      worker: third.worker({
        webhooks: {
          acme: { refund },
          stripe: {
            "invoice.paid": handle,
            "customer.created": handle,
            missed,
          },
        },
      }),
    },
  };
};
