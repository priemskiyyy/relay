import { dock, follow } from "@priemskiyyy/dock";
import { stripe } from "@priemskiyyy/dock/stripe";
import { readSecret } from "src/readSecret";
import { z } from "zod";

/** Whose event it is stands around it, and not in its data. */
const envelope = z.object({ account: z.string() });

/** A platform with Stripe Connect hears of all accounts at one address. */
export const platform = dock({
  connect: stripe({
    secrets: [readSecret("STRIPE_WEBHOOK_SECRET")],
    envelope,
    events: { "invoice.paid": z.object({ total: z.number() }) },
    follow: {
      customer: follow({
        on: ["customer.updated"],
        data: z.object({ id: z.string() }),
        envelope,
        // Two accounts are two shops, and each asks for its own customers.
        id: ({ id }, { account }) => `${account}/${id}`,
      }),
    },
  }),
});

type Stripe = {
  /** All that are connected with you, from your own table. */
  accounts: () => AsyncIterable<string>;
  /** `(asked, account) => client.events.list({ … }, { stripeAccount: account })` */
  listEvents: (
    asked: { since: Date; types: string[] },
    account: string,
  ) => AsyncIterable<object>;
};

const hasLeft = (error: unknown) =>
  z.object({ code: z.literal("account_invalid") }).safeParse(error).success;

/** Stripe lists the events of one account at a time, so it is you who knows whose they are. */
export const listLost = ({ accounts, listEvents }: Stripe) =>
  async function* (asked: { since: Date; types: string[] }) {
    for await (const account of accounts()) {
      try {
        for await (const event of listEvents(asked, account)) {
          yield { ...event, account };
        }
      } catch (error) {
        // Who has disconnected is no reason not to ask the others.
        if (!hasLeft(error)) {
          throw error;
        }
      }
    }
  };
