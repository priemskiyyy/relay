import type {
  PGlite,
  Transaction as PgliteTransaction,
} from "@electric-sql/pglite";
import type { RelayStore } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import type { MemoryTransaction } from "@priemskiyyy/relay/testing";
import type { SQL, TransactionSQL } from "bun";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { Kysely, Transaction as KyselyTransaction } from "kysely";
import type { Client, Pool, PoolClient } from "pg";
import type { Sql, TransactionSql } from "postgres";
import type { Driver } from "src/types/Driver";
import type { PostgresStore } from "src/types/PostgresStore";
import { drizzle } from "src/utils/drizzle";
import { kysely } from "src/utils/kysely";
import { pg } from "src/utils/pg";
import { pglite } from "src/utils/pglite";
import { postgres } from "src/utils/postgres";

type Rows = { orders: { id: string } };

type Question = Parameters<PostgresStore<TransactionSql>["query"]>;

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
  postgres({ sql }) satisfies PostgresStore<TransactionSql>;
  postgres({ sql: bun }) satisfies PostgresStore<TransactionSQL>;
  postgres({ driver }) satisfies PostgresStore<{ name: string }>;
  pg({ pool }) satisfies PostgresStore<PoolClient>;
  pglite({ db }) satisfies PostgresStore<PgliteTransaction>;
  kysely({ db: rows }) satisfies PostgresStore<KyselyTransaction<Rows>>;
  drizzle({ db: orm.pg }) satisfies PostgresStore<
    TransactionOf<NodePgDatabase>
  >;
  drizzle({ db: orm.pglite }) satisfies PostgresStore<
    TransactionOf<PgliteDatabase>
  >;
  drizzle({ db: orm.postgresjs }) satisfies PostgresStore<
    TransactionOf<PostgresJsDatabase>
  >;

  // A library that keeps a table of its own takes the store for a driver, and Relay takes it as before.
  pg({ pool }) satisfies Driver<PoolClient>;
  pg({ pool }) satisfies RelayStore<PoolClient>;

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

  // @ts-expect-error a question says whether it is in a transaction
  ["select 1", []] satisfies Question;

  // @ts-expect-error the client itself is no transaction
  ["select 1", [], sql] satisfies Question;

  // @ts-expect-error a client may read a date in its own way, so nobody can give one
  ["select $1", [new Date()], null] satisfies Question;

  // @ts-expect-error the store in memory has no tables
  memory() satisfies PostgresStore<MemoryTransaction>;
};
