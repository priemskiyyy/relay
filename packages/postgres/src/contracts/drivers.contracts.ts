import type {
  PGlite,
  Transaction as PgliteTransaction,
} from "@electric-sql/pglite";
import type { RelayStore } from "@priemskiyyy/relay";
import type { SQL, TransactionSQL } from "bun";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { Kysely, Transaction as KyselyTransaction } from "kysely";
import type { Client, Pool, PoolClient } from "pg";
import type { Sql, TransactionSql } from "postgres";
import type { Driver } from "src/types/Driver";
import { drizzle } from "src/utils/drizzle";
import { kysely } from "src/utils/kysely";
import { pg } from "src/utils/pg";
import { pglite } from "src/utils/pglite";
import { postgres } from "src/utils/postgres";

type Rows = { orders: { id: string } };

type Clients = {
  sql: Sql;
  bun: SQL;
  pool: Pool;
  client: Client;
  db: PGlite;
  rows: Kysely<Rows>;
  orm: {
    pg: NodePgDatabase;
    pglite: PgliteDatabase;
    postgresjs: PostgresJsDatabase;
  };
  driver: Driver<{ name: string }>;
};

/** Whether an order takes this client in the place of its transaction. */
type StandsFor<Client, Transaction> = [Client] extends [Transaction]
  ? true
  : false;

type TransactionOf<Database extends { transaction: (run: never) => unknown }> =
  Database["transaction"] extends (
    run: (transaction: infer Transaction) => Promise<infer _>,
    ...rest: never[]
  ) => unknown
    ? Transaction
    : never;

/** What `tx` is with every client, by the types of its own package, and which clients do not fit. */
export const verifyDrivers = ({
  sql,
  bun,
  pool,
  client,
  db,
  rows,
  orm,
  driver,
}: Clients) => {
  postgres({ sql }) satisfies RelayStore<TransactionSql>;
  postgres({ sql: bun }) satisfies RelayStore<TransactionSQL>;
  postgres({ driver }) satisfies RelayStore<{ name: string }>;
  pg({ pool }) satisfies RelayStore<PoolClient>;
  pglite({ db }) satisfies RelayStore<PgliteTransaction>;
  kysely({ db: rows }) satisfies RelayStore<KyselyTransaction<Rows>>;
  drizzle({ db: orm.pg }) satisfies RelayStore<TransactionOf<NodePgDatabase>>;
  drizzle({ db: orm.pglite }) satisfies RelayStore<
    TransactionOf<PgliteDatabase>
  >;
  drizzle({ db: orm.postgresjs }) satisfies RelayStore<
    TransactionOf<PostgresJsDatabase>
  >;

  // An order that was given the client itself would be saved outside of every transaction.
  false satisfies StandsFor<Sql, TransactionSql>;
  false satisfies StandsFor<SQL, TransactionSQL>;
  false satisfies StandsFor<Pool, PoolClient>;
  false satisfies StandsFor<PGlite, PgliteTransaction>;
  false satisfies StandsFor<Kysely<Rows>, KyselyTransaction<Rows>>;
  false satisfies StandsFor<NodePgDatabase, TransactionOf<NodePgDatabase>>;
  false satisfies StandsFor<PgliteDatabase, TransactionOf<PgliteDatabase>>;
  false satisfies StandsFor<
    PostgresJsDatabase,
    TransactionOf<PostgresJsDatabase>
  >;

  // @ts-expect-error a pool of pg has a function of its own
  postgres({ sql: pool });

  // @ts-expect-error one client is one connection, and a transaction of the worker would be in it with everybody else
  pg({ pool: client });

  // @ts-expect-error a PGlite has no pool
  pg({ pool: db });

  // @ts-expect-error a Kysely has a function of its own
  drizzle({ db: rows });

  // @ts-expect-error a client of postgres.js is no Drizzle
  drizzle({ db: sql });

  // @ts-expect-error either a client or a driver
  postgres({});
};
