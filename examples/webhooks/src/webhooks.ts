import { dock } from "@priemskiyyy/dock";
import { github } from "@priemskiyyy/dock/github";
import { stripe } from "@priemskiyyy/dock/stripe";
import { whatsapp } from "@priemskiyyy/dock/whatsapp";
import { customer } from "src/customer";
import { readSecret } from "src/readSecret";
import { z } from "zod";

export const senders = {
  stripe: stripe({
    secrets: [readSecret("STRIPE_WEBHOOK_SECRET")],
    // What happens once, and nobody can ask for later.
    events: {
      "invoice.paid": z.object({ customer: z.string(), total: z.number() }),
    },
    // What you keep a copy of.
    follow: { customer },
  }),
  github: github({
    secrets: [readSecret("GITHUB_WEBHOOK_SECRET")],
    events: {
      "issues.opened": z.object({
        issue: z.object({ number: z.number(), title: z.string() }),
      }),
    },
  }),
  whatsapp: whatsapp({
    secrets: [readSecret("WHATSAPP_APP_SECRET")],
    verifyToken: readSecret("WHATSAPP_VERIFY_TOKEN"),
    events: {
      "message.text": z.object({
        from: z.string(),
        text: z.object({ body: z.string() }),
      }),
    },
  }),
};

export const webhooks = dock(senders);
