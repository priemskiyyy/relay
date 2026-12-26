type Holder = {
  code?: unknown;
  errno?: unknown;
  originalCode?: unknown;
  cause?: unknown;
  meta?: unknown;
  driverAdapterError?: unknown;
};

/** The codes in an error, wherever a client keeps the one of PostgreSQL: Bun in `errno`, Drizzle in the `cause`, and Prisma in its `meta`, beside a code of its own. */
export const readCodes = (error: unknown): string[] => {
  if (typeof error !== "object" || error === null) {
    return [];
  }

  const holder: Holder = error;
  const { code, errno, originalCode, cause, meta, driverAdapterError } = holder;

  return [
    ...[code, errno, originalCode].filter((one) => typeof one === "string"),
    ...[cause, meta, driverAdapterError].flatMap(readCodes),
  ];
};
