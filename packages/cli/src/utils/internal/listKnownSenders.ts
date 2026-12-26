import type { Sender } from "@priemskiyyy/dock";
import { linear } from "@priemskiyyy/dock/linear";
import { paddle } from "@priemskiyyy/dock/paddle";
import { revenuecat } from "@priemskiyyy/dock/revenuecat";
import { slack } from "@priemskiyyy/dock/slack";
import { standard } from "@priemskiyyy/dock/standard";
import { stripe } from "@priemskiyyy/dock/stripe";
import { telegram } from "@priemskiyyy/dock/telegram";
import { whatsapp } from "@priemskiyyy/dock/whatsapp";

/** All whose events say in the body of which type they are. At GitHub and Shopify it stands in a header, and the body is what the event says. */
export const listKnownSenders = (): Sender[] => {
  const secrets = ["nothing-is-signed-here"];

  return [
    stripe({ secrets }),
    paddle({ secrets }),
    linear({ secrets }),
    // Slack reads whatever has a type, so it comes after those who say more.
    standard({ secrets }),
    slack({ secrets }),
    telegram({ secrets }),
    whatsapp({ secrets, verifyToken: "nobody-asks-here" }),
    revenuecat({ secrets }),
  ];
};
