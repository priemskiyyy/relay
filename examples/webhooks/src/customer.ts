import { follow } from "@priemskiyyy/dock";
import { z } from "zod";

/** Which events say something about a customer, and about whom. What they say is not asked: the work looks at Stripe itself. */
export const customer = follow({
  on: ["customer.subscription.*", "invoice.paid", "invoice.payment_failed"],
  data: z.object({ customer: z.string() }),
  id: ({ customer: id }) => id,
});
