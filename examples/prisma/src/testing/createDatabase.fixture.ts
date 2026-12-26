import { globSync, readFileSync } from "node:fs";
import { Client } from "pg";

const MIGRATIONS = new URL(
  "../../prisma/migrations/*/migration.sql",
  import.meta.url,
).pathname;

const ask = async (url: string, questions: string[]) => {
  const client = new Client({ connectionString: url });

  await client.connect();

  try {
    for (const question of questions) {
      await client.query(question);
    }
  } finally {
    await client.end();
  }
};

/** An empty database after all migrations, beside the ones of the other tests. `path` is where it looks for a name first. */
export const createDatabase = async (
  name: string,
  { path = "public" }: { path?: string } = {},
) => {
  const { DATABASE_URL: server } = process.env;

  if (server === undefined) {
    throw new Error("The samples need a PostgreSQL in DATABASE_URL.");
  }

  const database = `relay_test_prisma_${name}`;
  const url = new URL(server);

  url.pathname = `/${database}`;

  await ask(server, [
    `drop database if exists ${database} with (force)`,
    `create database ${database}`,
    `alter database ${database} set search_path = ${path}`,
  ]);

  await ask(
    url.href,
    globSync(MIGRATIONS)
      .toSorted()
      .map((file) => readFileSync(file, "utf8")),
  );

  return url.href;
};
