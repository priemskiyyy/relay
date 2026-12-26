import { dock } from "@priemskiyyy/dock";
import type { EventInfo } from "@priemskiyyy/dock";
import { standard } from "@priemskiyyy/dock/standard";
import { Relay } from "@priemskiyyy/relay";
import type { RelayStore, Tools } from "@priemskiyyy/relay";
import { readSecret } from "src/readSecret";
import { z } from "zod";

const mail = z.object({ email_id: z.string() });

/** Resend tells what became of a mail. */
const webhooks = dock({
  resend: standard({
    secrets: [readSecret("RESEND_WEBHOOK_SECRET")],
    events: {
      "email.delivered": mail,
      "email.bounced": mail,
      "email.complained": mail,
    },
  }),
});

export const createRelay = <Transaction>(store: RelayStore<Transaction>) =>
  new Relay({ store, jobs: { webhooks } });

type News = "delivered" | "address-gone" | "complained";

export type Mails = {
  /** Writes it to the mail that has this id at Resend. */
  confirm: (
    mail: { id: string },
    news: { status: News },
  ) => Promise<{ status: "recorded" | "unknown-message" }>;
};

const ONE_HOUR = 60 * 60_000;

export const mailsWork = ({ confirm }: Mails) => {
  const note =
    (status: News) =>
    async (
      { email_id: id }: { email_id: string },
      { event, later, fail }: Tools<unknown> & { event: EventInfo },
    ) => {
      const answer = await confirm({ id }, { status });

      if (answer.status === "recorded") {
        return;
      }

      // Whoever sends a mail saves its id a moment later, and Resend may be faster.
      if (event.at !== null && Date.now() - event.at.getTime() < ONE_HOUR) {
        later("10s");
      }

      fail(`Nobody here has sent the mail ${id}.`);
    };

  return {
    webhooks: {
      resend: {
        "email.delivered": note("delivered"),
        "email.bounced": note("address-gone"),
        "email.complained": note("complained"),
      },
    },
  };
};
