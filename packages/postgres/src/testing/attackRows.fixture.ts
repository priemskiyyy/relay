import { deepEqual } from "node:assert/strict";
import { job, Relay } from "@priemskiyyy/relay";
import { simulate } from "@priemskiyyy/relay/testing";
import type { TestClient } from "src/testing/TestClient.fixture";
import { z } from "zod";

/** Whatever goes wrong with SQL inside of `finish`, over a real database: each row is there once, and so is the job that it orders. */
export const attackRows = async <Transaction>({
  open,
  ask,
  write,
}: TestClient<Transaction>) => {
  const input = z.object({ text: z.string() });

  const relay = new Relay({
    store: open(),
    jobs: {
      first: job({ input, retry: { times: 5 } }),
      second: job({ input, retry: { times: 5 } }),
    },
  });

  const app = simulate(relay, {
    tx: "real",
    world: (jobs) => ({ jobs }),
    work: ({ jobs }) => ({
      first: async ({ text }, { finish }) => {
        await finish(async (tx) => {
          await write(tx, text);
          await jobs.second({ text: `after ${text}` }, { tx });
        });
      },
      second: ({ text }, { finish }) => finish((tx) => write(tx, text)),
    }),
  });

  const { stories } = await app.attack({
    act: async ({ jobs }) => {
      await ask("truncate jobs, written restart identity");
      await jobs.first({ text: "one" }, { tx: "none" });
    },
    check: async () => {
      deepEqual(await ask("select text from written order by text"), [
        { text: "after one" },
        { text: "one" },
      ]);
      deepEqual(await ask("select id::text from jobs"), []);
    },
  });

  return stories;
};
