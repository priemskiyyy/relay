import type { Work } from "src/relay";
import type { Services } from "src/services";

export const webhooks = ({ db, mail }: Services): Work["webhooks"] => ({
  stripe: {
    "invoice.paid": async ({ metadata: { order } }, { finish, event }) =>
      finish((tx) => db.markPaid(tx, order, event.at ?? new Date())),
    // The shop does not ask Stripe for what never came.
    missed: null,
  },
  resend: {
    "email.bounced": async ({ to }) => {
      await mail.block(to);
    },
  },
});
