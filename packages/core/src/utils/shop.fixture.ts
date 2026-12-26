import { memory } from "src/testing/memory";
import type { Handlers } from "src/types/Handlers";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import { every } from "src/utils/every";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { z } from "zod";

export const order = z.object({ order: z.object({ id: z.string() }) });

/** The jobs of a small shop, for the tests of the core. */
export const shopJobs = {
  billing: {
    sendInvoice: job({
      input: order,
      unique: { by: ({ order: { id } }) => id, until: "forever" },
      retry: { times: 2, first: "1m", longest: "90s" },
    }),
    remindUnpaid: every("day", { at: "09:00", zone: "Europe/Berlin" }),
  },
  photos: {
    resize: job({
      input: z.object({ album: z.string(), photo: z.number().default(1) }),
      lane: { by: ({ album }) => album, atOnce: 2 },
    }),
  },
};

const idle = async () => {};

export type ShopWork = Handlers<typeof shopJobs, MemoryTransaction>;

/** A shop with an empty store, whose worker does nothing but what it is told here. */
export const openShop = () => {
  const store = memory();
  const relay = new Relay({ store, jobs: shopJobs });

  const createWork = ({
    sendInvoice = idle,
    remindUnpaid = idle,
    resize = idle,
  }: Partial<ShopWork["billing"] & ShopWork["photos"]>): ShopWork => ({
    billing: { sendInvoice, remindUnpaid },
    photos: { resize },
  });

  return { store, relay, jobs: relay.jobs, createWork };
};
