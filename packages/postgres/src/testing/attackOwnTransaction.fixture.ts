import { deepEqual, ok } from "node:assert/strict";
import { job, Relay } from "@priemskiyyy/relay";
import { simulate } from "@priemskiyyy/relay/testing";
import type { TestClient } from "src/testing/TestClient.fixture";
import { z } from "zod";

/** A service is asked in the middle of a transaction that the handler began itself. When the worker dies there, its lock has to go, or the next worker and the next story wait for ever. */
export const attackOwnTransaction = async <Transaction>({
  open,
  ask,
  write,
}: TestClient<Transaction>) => {
  const input = z.object({ text: z.string() });
  const store = open();

  const relay = new Relay({ store, jobs: { mail: job({ input }) } });

  const app = simulate(relay, {
    tx: "real",
    world: () => {
      const sent: string[] = [];

      return {
        sent,
        send: async (text: string) => {
          sent.push(text);
        },
      };
    },
    work: ({ send }) => ({
      mail: async ({ text }) => {
        await store.transaction(async (tx) => {
          await write(tx, text);
          await send(text);
        });
      },
    }),
  });

  const { stories } = await app.attack({
    troubles: 1,
    act: async ({ jobs }) => {
      await ask("truncate jobs, written restart identity");
      await jobs.mail({ text: "one" }, { tx: "none" });
    },
    check: async ({ world: { sent } }) => {
      const rows = await ask("select text from written");

      ok(sent.length >= rows.length);
      deepEqual(rows[0], { text: "one" });
    },
  });

  return stories;
};
