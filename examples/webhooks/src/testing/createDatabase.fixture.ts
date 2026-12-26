import { schema } from "@priemskiyyy/relay-postgres";
import postgres from "postgres";

/** An empty database with the tables of the app, beside the ones of the other tests. */
export const createDatabase = async (name: string) => {
  const { DATABASE_URL: server } = process.env;

  if (server === undefined) {
    throw new Error("The tests of the app need a PostgreSQL in DATABASE_URL.");
  }

  const url = new URL(server);

  const database = `relay_test_${name}`;

  url.pathname = `/${database}`;

  const admin = postgres(server, { max: 1, onnotice: () => {} });

  await admin`drop database if exists ${admin(database)} with (force)`;
  await admin`create database ${admin(database)}`;
  await admin.end();

  const app = postgres(url.href, { max: 1, onnotice: () => {} });

  await app.unsafe(schema);
  await app`create table customers (id text primary key, plan text)`;
  await app.end();

  return url.href;
};
