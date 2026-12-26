import { z } from "zod";

const secrets = z.string().transform((list) => list.split(","));

/** What the shop needs from its environment. Secrets are a list, because there are two of them while one is changed. */
export const env = z
  .object({ SHOP_STRIPE_SECRETS: secrets, SHOP_RESEND_SECRETS: secrets })
  .parse(process.env);
