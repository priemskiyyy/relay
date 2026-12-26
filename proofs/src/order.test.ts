import { dock, follow } from "@priemskiyyy/dock";
import type { Note } from "@priemskiyyy/dock";
import { whatsapp } from "@priemskiyyy/dock/whatsapp";
import { Relay } from "@priemskiyyy/relay";
import { Pool } from "pg";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { pg } from "src/utils/pg";
import { expect, test } from "vitest";
import { z } from "zod";

const SECRET = "only-for-tests";
const ROUNDS = 40;

const people = Array.from({ length: 10 }, (_, at) => `49170000${at}`);

const meta = whatsapp({
  secrets: [SECRET],
  verifyToken: "only-for-tests",
  events: { "message.text": z.object({ from: z.string() }) },
  follow: {
    person: follow({
      on: ["message.*"],
      data: z.object({ from: z.string() }),
      id: ({ from }) => from,
    }),
  },
});

/** One request with a message of each of them, in this order. */
const createRequest = async (round: number, order: string[]) => {
  const messages = order.map((from, at) => ({
    id: `wamid_${round}_${order[0]}_${at}`,
    from,
    type: "text",
    timestamp: "1735000000",
  }));

  const body = JSON.stringify({
    entry: [{ changes: [{ field: "messages", value: { messages } }] }],
  });

  const headers = await meta.spec.proof.sign(
    { headers: new Headers(), body, now: Date.now() },
    SECRET,
  );

  return new Request("http://localhost/", { method: "POST", body, headers });
};

test(
  "two requests about the same people, in another order, never wait for each other",
  { timeout: 120_000 },
  async () => {
    const pool = new Pool({
      connectionString: await createDatabase("order"),
      max: 10,
    });

    const notes: Note[] = [];

    const relay = new Relay({
      store: pg({ pool }),
      jobs: {
        webhooks: dock(
          { whatsapp: meta },
          { onReceive: (note) => notes.push(note) },
        ),
      },
    });

    const statuses: number[] = [];

    for (let round = 0; round < ROUNDS; round += 1) {
      const both = await Promise.all([
        createRequest(round, people),
        createRequest(round, people.toReversed()),
      ]);

      const answers = await Promise.all(
        both.map((request) => relay.jobs.webhooks.whatsapp(request)),
      );

      statuses.push(...answers.map(({ status }) => status));
    }

    await pool.end();

    expect(notes.filter(({ answer }) => answer !== "queued")).toEqual([]);
    expect(new Set(statuses)).toEqual(new Set([200]));
  },
);
