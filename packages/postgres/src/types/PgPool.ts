import type { PgAsk } from "src/types/internal/PgAsk";

/**
 * What the store needs of a `Pool` of pg.
 *
 * @example
 * ```ts
 * const pool: PgPool<PoolClient> = new Pool({ connectionString });
 * ```
 */
export type PgPool<Client> = PgAsk & {
  connect: {
    (): Promise<Client>;
    // The pool has this one too, and TypeScript compares the two one by one.
    (
      done: (
        error: Error | undefined,
        client: Client | undefined,
        release: (release?: unknown) => void,
      ) => void,
    ): void;
  };
};
