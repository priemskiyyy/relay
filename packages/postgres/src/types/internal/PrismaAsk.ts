/** What a client of Prisma and one of its transactions have in common. */
export type PrismaAsk = {
  $queryRawUnsafe: <Rows>(
    text: string,
    ...values: (string | number | null)[]
  ) => PromiseLike<Rows>;
};
