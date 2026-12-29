import type { PrismaAsk } from "src/types/internal/PrismaAsk";
import type { PrismaDatabase } from "src/types/PrismaDatabase";
import type { PrismaTransaction } from "src/types/PrismaTransaction";
import { assertClient } from "src/utils/internal/assertClient";
import { assertUsable } from "src/utils/internal/assertUsable";
import { createStore } from "src/utils/internal/createStore";

/**
 * Keeps jobs in the table `jobs`, with your Prisma. A transaction is the one of `db.$transaction`.
 *
 * @example
 * ```ts
 * const store = prisma({ db: new PrismaClient({ adapter }) });
 * ```
 */
export const prisma = <Transaction extends PrismaAsk>({
  db,
}: {
  db: PrismaDatabase<Transaction>;
}) =>
  createStore<PrismaTransaction<Transaction>>({
    query: async (text, values, transaction) => {
      // The type refuses it too, but not in a helper that takes a `Prisma.TransactionClient`: for Prisma its client is one.
      if (transaction?.$disconnect !== undefined) {
        throw new Error(
          'This `tx` is the client itself, so the order would be saved outside of every transaction. Give it the one of `db.$transaction`, or "none".',
        );
      }

      const client = transaction ?? db;

      assertClient(client, "$queryRawUnsafe");

      const rows = await client.$queryRawUnsafe<object[]>(text, ...values);

      return rows.map((row) => ({ ...row }));
    },
    transaction: (run) =>
      db.$transaction(async (transaction) => {
        const answer = await run(transaction);

        await assertUsable((text) => transaction.$queryRawUnsafe(text));

        return answer;
      }),
  });
