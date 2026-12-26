/** What a pool of pg, a client of pg and PGlite have in common. */
export type PgAsk = {
  query: (
    text: string,
    values: (string | number | null)[],
  ) => Promise<{ rows: object[] }>;
};
