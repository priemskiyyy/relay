import { setTimeout as sleep } from "node:timers/promises";
import { job, Relay } from "@priemskiyyy/relay";
import { pg } from "@priemskiyyy/relay-postgres/pg";
import { Pool } from "pg";
import { z } from "zod";

// One machine of the kill test, a process of its own. It runs what is built, as an app would.

const { DATABASE_URL: connectionString, CARELESS: careless } = process.env;
const pool = new Pool({ connectionString, max: 10 });

const relay = new Relay({
  store: pg({ pool }),
  jobs: {
    work: job({
      input: z.object({ number: z.number() }),
      timeout: "500ms",
      retry: { times: 50, first: "10ms", longest: "50ms" },
    }),
  },
});

type Client = {
  query: (text: string, values: string[]) => Promise<unknown>;
};

/** Writes, and is busy for a moment after that, as many handlers are. Without the moment a fast machine leaves almost no time to die between the row and the end of its job. */
const write = async (client: Client, number: number) => {
  await client.query("insert into written (text) values ($1)", [`${number}`]);
  await sleep(15);
};

const worker = relay.worker(
  {
    work: async ({ number }, { finish }) => {
      // The mistake that `finish` is there for. With it, the test has to fail.
      if (careless === "yes") {
        await write(pool, number);

        return;
      }

      await finish(async (client) => {
        await write(client, number);
      });
    },
  },
  { onError: () => {} },
);

worker.start({ atOnce: 20 });
