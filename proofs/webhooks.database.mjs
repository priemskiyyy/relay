import { setTimeout as sleep } from "node:timers/promises";
import { schema } from "@priemskiyyy/relay-postgres";
import connect from "postgres";

// What the proofs about webhooks ask the database of the machine.

const ask = async (url, question) => {
  const sql = connect(url, { max: 1, onnotice: () => {} });

  try {
    return await question(sql);
  } finally {
    await sql.end();
  }
};

/** The table of Relay, and one for what the handlers have done. */
export const createTables = (url) =>
  ask(url, async (sql) => {
    // What was committed is still there after a crash, as in production. Our servers for tests do not promise it.
    await sql`alter role relay set synchronous_commit = on`;
    await sql.unsafe(schema);
    await sql`create table written (id serial primary key, text text not null)`;
  });

/** The daily look of Dock waits for tomorrow, and is no webhook. */
const readLeft = (url) =>
  ask(url, async (sql) => {
    const [{ left }] =
      await sql`select count(*)::int as left from jobs where state <> 'DONE' and task <> 'webhooks.again'`;

    return left;
  });

/** How many were written, and how many different ones, as soon as every job is done. */
export const readWritten = async (url) => {
  const end = Date.now() + 60_000;

  while ((await readLeft(url)) > 0) {
    if (Date.now() > end) {
      throw new Error("The webhooks are not done after a minute");
    }

    await sleep(100);
  }

  const [seen] = await ask(
    url,
    (sql) =>
      sql`select count(*)::int as written, count(distinct text)::int as different from written`,
  );

  return seen;
};
