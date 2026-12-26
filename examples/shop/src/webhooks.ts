import { dock } from "@priemskiyyy/dock";
import { standard } from "@priemskiyyy/dock/standard";
import { stripe } from "@priemskiyyy/dock/stripe";
import { env } from "src/env";
import { z } from "zod";

export const webhooks = dock({
  stripe: stripe({
    secrets: env.SHOP_STRIPE_SECRETS,
    events: {
      "invoice.paid": z.object({ metadata: z.object({ order: z.string() }) }),
    },
  }),
  resend: standard({
    secrets: env.SHOP_RESEND_SECRETS,
    events: { "email.bounced": z.object({ to: z.array(z.string()) }) },
  }),
});
