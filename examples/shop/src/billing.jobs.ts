import { every, job } from "@priemskiyyy/relay";
import { z } from "zod";

export const sendInvoice = job({
  input: z.object({ order: z.object({ id: z.string() }) }),
  unique: { by: ({ order }) => order.id, until: "forever" },
  retry: { times: 5, first: "10s" },
});

export const remindUnpaid = every("day", {
  at: "09:00",
  zone: "Europe/Berlin",
});
