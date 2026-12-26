import { dock, follow } from "@priemskiyyy/dock";
import { stripe } from "@priemskiyyy/dock/stripe";
import { every, job, Relay } from "@priemskiyyy/relay";
import { postgres, schema } from "@priemskiyyy/relay-postgres";
import postgresjs from "postgres";
import { NTH, toShortIds } from "src/testing/shortIds.fixture";
import { runCli } from "src/utils/runCli";
import { z } from "zod";

const readServer = () => {
  const { DATABASE_URL: url } = process.env;

  if (url === undefined) {
    throw new Error(
      "The tests need a PostgreSQL. `pnpm test:unit` starts one, or set DATABASE_URL to yours. They make databases of their own there, named relay_test_..., and touch no other.",
    );
  }

  return url;
};

const createDatabase = async (name: string, isolation: string) => {
  const url = new URL(readServer());
  const sql = postgresjs(url.href, { max: 1 });
  const database = `relay_test_cli_${name}`;

  await sql.unsafe(`drop database if exists ${database} with (force)`);
  await sql.unsafe(`create database ${database}`);
  await sql.unsafe(
    `alter database ${database} set default_transaction_isolation = '${isolation}'`,
  );
  await sql.end();

  url.pathname = `/${database}`;

  return url.href;
};

const letter = z.object({ to: z.string() });

const customer = follow({
  on: ["customer.*"],
  data: z.object({ id: z.string() }),
  id: ({ id }) => id,
});

const jobs = {
  mails: {
    letter: job({
      input: letter,
      unique: { by: ({ to }) => to, until: "forever" },
      retry: { times: 3 },
      was: ["mails.hello"],
    }),
    note: job({ input: letter }),
    reminder: job({
      input: letter,
      unique: { by: ({ to }) => to, until: "done" },
    }),
    welcome: job({
      input: letter,
      unique: { by: ({ to }) => to, until: "started" },
    }),
    digest: every("day", { at: "09:00", zone: "UTC" }),
  },
  photos: {
    resize: job({
      input: z.object({ album: z.string() }),
      lane: { by: ({ album }) => album, atOnce: 2 },
    }),
  },
  webhooks: dock({
    stripe: stripe({
      secrets: ["whsec_a-test"],
      events: { "invoice.paid": z.object({ total: z.number() }) },
      follow: { customer },
    }),
  }),
};

/** A shop with a database of its own, and what somebody sees who types a command there. */
export const openShop = async (
  name: string,
  { isolation = "read committed" }: { isolation?: string } = {},
) => {
  const sql = postgresjs(await createDatabase(name, isolation), {
    onnotice: () => {},
  });

  await sql.unsafe(schema);
  await sql.unsafe(NTH);

  const relay = new Relay({ store: postgres({ sql }), jobs });

  /** The id of the job that is meant with `#4`, or one that nobody has. */
  const toWord = async (word: string) => {
    if (!/^#\d+$/.test(word)) {
      return word;
    }

    const [row] = await sql<{ id: string }[]>`
      select id::text as id from jobs where nth(id) = ${word.slice(1)}`;

    return (
      row?.id ??
      `00000000-0000-8${word.slice(1).padStart(3, "0")}-8000-000000000000`
    );
  };

  /** Types `relay ...`, with `#4` for the id of the fourth job. Without an answer nobody sits there, as in a deploy. `meanwhile` happens while it waits for the answer. */
  const type = async (
    words: string[],
    {
      answer,
      file = "{}",
      meanwhile = async () => {},
    }: {
      answer?: string;
      file?: string;
      meanwhile?: () => Promise<unknown>;
    } = {},
  ) => {
    const lines: string[] = [];

    const write = (line: string) => {
      lines.push(toShortIds(line));
    };

    const question = async (text: string) => {
      write(text);
      await meanwhile();

      return answer ?? "";
    };

    const code = await runCli(await Promise.all(words.map(toWord)), {
      say: write,
      complain: write,
      question: answer === undefined ? null : question,
      load: async () => ({ relay }),
      read: async () => file,
      lookup: async () => ["127.0.0.1"],
      fetch: (url, init) => relay.jobs.webhooks.stripe(new Request(url, init)),
    });

    return [...lines, `ends with ${code}`];
  };

  /** The same for a program: what it reads, and the code that it sees. */
  const ask = async (words: string[]) => {
    // Somebody who could answer is there, and is not asked.
    const [said = "", ...more] = await type([...words, "--json"], {
      answer: "y",
    });

    const json: unknown = JSON.parse(said);

    return [json, ...more];
  };

  /** Does what is due, and every job ends as `end` says. */
  const work = (end: () => Promise<void>) =>
    relay
      .worker({
        mails: {
          letter: end,
          note: end,
          reminder: end,
          welcome: end,
          digest: end,
        },
        photos: { resize: end },
        webhooks: {
          stripe: {
            "invoice.paid": end,
            missed: null,
            follow: { customer: { look: end, everyone: () => [] } },
          },
        },
      })
      .drain();

  return { relay, sql, type, ask, work };
};
