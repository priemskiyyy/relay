import type { PgPool } from "src/types/PgPool";
import { askPg } from "src/utils/internal/askPg";
import { createStore } from "src/utils/internal/createStore";
import { createUnsavedError } from "src/utils/internal/createUnsavedError";
import { lockTransaction } from "src/utils/internal/lockTransaction";

type PgClient = {
  query: (
    text: string,
    values: (string | number | null)[],
  ) => Promise<{ rows: object[]; command?: string }>;
  release: (error?: Error | boolean) => void;
};

type Listener = (target: object) => void;

/** The pools and connections that have a listener already, whatever the number of stores over them. */
const known = new WeakSet<object>();

const listen = (target: object, events: { [event: string]: Listener }) => {
  if (known.has(target)) {
    return;
  }

  if ("on" in target && typeof target.on === "function") {
    known.add(target);

    for (const [event, listener] of Object.entries(events)) {
      Reflect.apply(target.on, target, [event, listener]);
    }
  }
};

/** A connection that breaks is told to whoever has it, and else to its pool. Without a listener, Node would end the process. The next question fails or gets a new connection, so nothing is hidden. */
const listenToClient: Listener = (client) => {
  listen(client, { error: () => {} });
};

/** It tells of each new connection, so those that the app takes have a listener too. */
const listenToPool: Listener = (pool) => {
  listen(pool, { error: () => {}, connect: listenToClient });
};

/**
 * Keeps jobs in the table `jobs`, with the pool of pg. A transaction is a client that has begun one.
 *
 * @example
 * ```ts
 * const store = pg({ pool: new Pool({ connectionString }) });
 * ```
 */
export const pg = <Client extends PgClient>({
  pool,
}: {
  pool: PgPool<Client>;
}) => {
  const connect = async () => {
    const client = await pool.connect();

    // It may be older than this store.
    listenToClient(client);

    return client;
  };

  listenToPool(pool);

  return createStore<Client>({
    query: (text, values, client) => askPg(client ?? pool, text, values),
    transaction: async (run) => {
      const client = await connect();
      const { transaction, lock } = lockTransaction(client);

      try {
        await client.query("begin", []);

        const answer = await run(transaction);

        // After this the pool gives the connection to somebody else, and a late question would land in their transaction.
        lock();

        const { command } = await client.query("commit", []);

        // After an error that `run` caught, PostgreSQL takes everything back, and does not complain.
        if (command === "ROLLBACK") {
          throw createUnsavedError();
        }

        client.release();

        return answer;
      } catch (error) {
        lock();
        // This closes the connection, and PostgreSQL rolls back. An order to roll back would wait for a question that still runs, and a broken connection would never go back to the pool.
        client.release(true);

        throw error;
      }
    },
  });
};
