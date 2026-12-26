import type { PrismaAsk } from "src/types/internal/PrismaAsk";
import type { PrismaTransaction } from "src/types/PrismaTransaction";

/**
 * What the store needs of a client that Prisma has generated, with extensions or without.
 *
 * @example
 * ```ts
 * const db: PrismaDatabase<Prisma.TransactionClient> = new PrismaClient({ adapter });
 * ```
 */
export type PrismaDatabase<Transaction> = PrismaAsk & {
  $transaction: <Value>(
    run: (transaction: PrismaTransaction<Transaction>) => Promise<Value>,
  ) => Promise<Value>;
};
