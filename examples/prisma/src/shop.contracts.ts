import type { RelayStore } from "@priemskiyyy/relay";
import { prisma } from "@priemskiyyy/relay-postgres/prisma";
import type { PrismaTransaction } from "@priemskiyyy/relay-postgres/prisma";
import type { Prisma, PrismaClient } from "src/generated/prisma/client";
import type { openShop } from "src/shop";

type Shop = Pick<ReturnType<typeof openShop>, "db" | "relay" | "jobs">;

/** What `tx` is with the client that Prisma generated for the shop, and what is none. */
export const verifyShop = async (
  { db, relay, jobs }: Shop,
  logged: PrismaClient<"query">,
) => {
  prisma({ db }) satisfies RelayStore<
    PrismaTransaction<Prisma.TransactionClient>
  >;
  prisma({ db: logged }) satisfies RelayStore<
    PrismaTransaction<Prisma.TransactionClient>
  >;

  relay.worker({
    ship: async ({ order }, { finish }) =>
      finish(async (tx) => {
        await tx.order.delete({ where: { id: order } });
        // @ts-expect-error the shop has no such table
        await tx.invoice.deleteMany();
      }),
  });

  const extended = db.$extends({
    model: { order: { countAll: async () => 0 } },
  });

  const store = prisma({ db: extended });

  await store.transaction(async (tx) => {
    await tx.order.countAll();
  });

  await extended.$transaction(async (tx) => {
    await store.add([], tx);
  });

  // @ts-expect-error this order would be saved outside of every transaction
  await jobs.ship({ order: "o1" }, { tx: db });

  // @ts-expect-error with extensions, too
  await store.add([], extended);
};
