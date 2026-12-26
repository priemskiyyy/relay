const readProperty = (value: unknown, name: string): unknown => {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  return Reflect.get(value, name);
};

/**
 * Closes the connection of a Drizzle transaction when it is one from a pool of `pg`, and PostgreSQL rolls back.
 *
 * Drizzle would give it back to the pool, and work that nobody waits for any more could still write on it, outside of every transaction. The other clients refuse that themselves.
 */
export const closeConnection = (transaction: unknown) => {
  const client = readProperty(readProperty(transaction, "session"), "client");
  const end = readProperty(client, "end");
  const isFromPool = typeof readProperty(client, "release") === "function";

  if (isFromPool && typeof end === "function") {
    Reflect.apply(end, client, []);
  }
};
