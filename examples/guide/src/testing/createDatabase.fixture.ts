import { schema } from "@priemskiyyy/relay-postgres";
import postgres from "postgres";

/** An empty database with the table of Relay and one of an app, beside the ones of the other tests. `path` is where it looks for a name first. */
export const createDatabase = async (
  name: string,
  { path = "public" }: { path?: string } = {},
) => {
  const { DATABASE_URL: server } = process.env;

  if (server === undefined) {
    throw new Error("The samples need a PostgreSQL in DATABASE_URL.");
  }

  const database = `relay_test_guide_${name}`;
  const url = new URL(server);

  url.pathname = `/${database}`;

  const admin = postgres(server, { max: 1, onnotice: () => {} });

  await admin`drop database if exists ${admin(database)} with (force)`;
  await admin`create database ${admin(database)}`;
  await admin.unsafe(`alter database ${database} set search_path = ${path}`);
  await admin.end();

  const sql = postgres(url.href, { max: 1, onnotice: () => {} });

  await sql.unsafe(schema);
  await sql`create table orders (id text primary key)`;
  await sql.end();

  return url.href;
};
