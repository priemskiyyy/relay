import { Client } from "pg";
import { CLOCK } from "src/testing/clock.fixture";
import { RIGHTS } from "src/testing/rights.fixture";
import { schema } from "src/utils/schema";

const readServer = () => {
  const { DATABASE_URL: url } = process.env;

  if (url === undefined) {
    throw new Error(
      "The tests need a PostgreSQL. `pnpm test:unit` starts one, or set DATABASE_URL to yours. They make databases of their own there, named relay_test_..., and touch no other.",
    );
  }

  return url;
};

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

/** Makes an empty database with the table of Relay, and says where it is. With `rights: "app"` whoever connects can do what the docs ask for, and nothing else. */
export const createDatabase = async (
  name: string,
  { rights = "all" }: { rights?: "all" | "app" } = {},
) => {
  const server = readServer();
  const database = `relay_test_${name}`;
  const url = new URL(server);

  url.pathname = `/${database}`;

  await ask(server, [
    `drop database if exists ${database} with (force)`,
    `create database ${database}`,
    `alter database ${database} set search_path = clock, public, pg_catalog`,
  ]);
  await ask(url.href, [CLOCK, schema]);

  if (rights === "app") {
    await ask(url.href, [
      RIGHTS,
      `alter database ${database} set role = 'relay_test_app'`,
    ]);
  }

  return url.href;
};
