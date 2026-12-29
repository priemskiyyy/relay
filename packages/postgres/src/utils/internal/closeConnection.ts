import { readProperty } from "src/utils/internal/readProperty";

/**
 * Closes the connection of a Drizzle transaction when it is one from a pool of `pg`, and PostgreSQL rolls back.
 *
 * Drizzle would send a `rollback`, and wait for a question that still runs.
 */
export const closeConnection = (transaction: unknown) => {
  const client = readProperty(readProperty(transaction, "session"), "client");
  const end = readProperty(client, "end");
  const isFromPool = typeof readProperty(client, "release") === "function";

  if (isFromPool && typeof end === "function") {
    Reflect.apply(end, client, []);
  }
};
