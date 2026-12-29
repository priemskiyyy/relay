import { lockTransaction } from "src/utils/internal/lockTransaction";
import { readProperty } from "src/utils/internal/readProperty";

type PoolSession = {
  client: {
    query: (...question: unknown[]) => unknown;
    release: () => unknown;
  };
};

const isPoolSession = (value: unknown): value is PoolSession => {
  const client = readProperty(value, "client");

  return (
    typeof readProperty(client, "query") === "function" &&
    typeof readProperty(client, "release") === "function"
  );
};

/** What Drizzle asks itself when the work is over. */
const ENDS = new Set<unknown>(["commit", "rollback"]);

/**
 * Gives back what locks the queries that Drizzle built in a transaction over a pool of `pg`.
 *
 * Drizzle sends a query when somebody waits for it. That may be after the end, when the pool has given the connection to somebody else. The other clients refuse that themselves.
 */
export const lockSession = (db: unknown, transaction: unknown) => {
  const session = readProperty(transaction, "session");
  const below = readProperty(db, "session");

  // A Drizzle on one client asks everything in the same session, also after the end. Behind an object of the app nobody can tell, and then its next question is worth more than a lock.
  if (!isPoolSession(session) || below === undefined || session === below) {
    return () => {};
  }

  const { client } = session;
  const { transaction: guarded, lock } = lockTransaction(client);

  session.client = guarded;

  return () => {
    lock();
    session.client = {
      query: (question, ...values) => {
        const isEnd = ENDS.has(readProperty(question, "text"));

        return (isEnd ? client : guarded).query(question, ...values);
      },
      release: () => client.release(),
    };
  };
};
