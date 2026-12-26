import { job, Relay } from "@priemskiyyy/relay";
import { prisma } from "@priemskiyyy/relay-postgres/prisma";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "src/generated/prisma/client";
import { z } from "zod";

const ship = job({
  input: z.object({ order: z.string() }),
  unique: { by: ({ order }) => order, until: "forever" },
});

export const openShop = ({ url }: { url: string }) => {
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });

  const relay = new Relay({ store: prisma({ db }), jobs: { ship } });

  return { db, relay, jobs: relay.jobs };
};
