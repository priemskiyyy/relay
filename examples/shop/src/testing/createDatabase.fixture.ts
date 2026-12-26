import postgres from "postgres";
import { schema } from "src/schema";

/** An empty database with the tables of the shop, beside the ones of the other tests. */
export const createDatabase = async (name: string) => {
  const { DATABASE_URL: server } = process.env;

  if (server === undefined) {
    throw new Error("The tests of the shop need a PostgreSQL in DATABASE_URL.");
  }

  const url = new URL(server);
  const database = `relay_test_${name}`;

  url.pathname = `/${database}`;

  const admin = postgres(server, { max: 1, onnotice: () => {} });

  await admin`drop database if exists ${admin(database)} with (force)`;
  await admin`create database ${admin(database)}`;
  await admin.end();

  const shop = postgres(url.href, { max: 1, onnotice: () => {} });

  await shop.unsafe(schema);
  await shop.end();

  return url.href;
};
