import { setTimeout as sleep } from "node:timers/promises";
import { dock, follow } from "@priemskiyyy/dock";
import { stripe } from "@priemskiyyy/dock/stripe";
import { Relay } from "@priemskiyyy/relay";
import { Pool } from "pg";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { pg } from "src/utils/pg";
import { z } from "zod";

const WORKERS = 4;
const SENDERS = 10;
const CUSTOMERS = 40;

/** One of ten is never sent, and one of twenty handlers fails. */
const LOST = 0.1;
const FAILS = 0.05;

const DAY = 24 * 60 * 60_000;

const secret = "a-long-secret";
const about = z.object({ customer: z.string() });

type Listed = {
  id: string;
  type: string;
  created: number;
  data: { object: { customer: string } };
};

const failNowAndThen = () => {
  if (Math.random() < FAILS) {
    throw new Error("bad luck");
  }
};

/** The one in the middle, or whichever part of the way. */
const pickAt = (sorted: number[], part: number) =>
  Math.round((sorted[Math.floor(sorted.length * part)] ?? 0) * 10) / 10;

/** On a real PostgreSQL, with four workers. Things change at the shop again and again, looks take a while, handlers fail, every webhook comes twice, and some never come. */
export const runWebhooks = async (events: number) => {
  const connectionString = await createDatabase("dock");
  const pool = new Pool({ connectionString, max: 40 });

  await pool.query("create table done (id text not null)");

  const ids = Array.from({ length: CUSTOMERS }, (_, at) => `cus_${at}`);
  const theirs = new Map(ids.map((id) => [id, 0]));
  const ours = new Map(ids.map((id) => [id, 0]));
  const listed: Listed[] = [];
  const under = new Set<string>();

  const count = {
    lost: 0,
    found: 0,
    refused: 0,
    looks: 0,
    beside: 0,
    back: 0,
  };

  const shop = stripe({
    secrets: [secret],
    events: { "invoice.paid": about },
    follow: {
      customer: follow({
        on: ["invoice.paid"],
        data: about,
        id: ({ customer }) => customer,
      }),
    },
  });

  const webhooks = dock(
    { stripe: shop },
    {
      onReceive: ({ answer }) => {
        if (answer === "found") {
          count.found += 1;
        }
      },
      retry: { first: "10ms", longest: "100ms", times: 50 },
    },
  );

  const relay = new Relay({ store: pg({ pool }), jobs: { webhooks } });

  /** Looks at the shop, waits, and saves what it saw. Beside another look at the same one, the older answer could be saved last. */
  const look = async ({ id }: { id: string }) => {
    count.looks += 1;
    count.beside += under.has(id) ? 1 : 0;
    under.add(id);

    try {
      const now = theirs.get(id) ?? 0;

      await sleep(Math.random() * 20);
      failNowAndThen();
      count.back += now < (ours.get(id) ?? 0) ? 1 : 0;
      ours.set(id, now);
    } finally {
      under.delete(id);
    }
  };

  const workers = Array.from({ length: WORKERS }, () => {
    const worker = relay.worker({
      webhooks: {
        stripe: {
          "invoice.paid": async (_, { event, finish }) => {
            failNowAndThen();

            await finish((client) =>
              client.query("insert into done (id) values ($1)", [event.id]),
            );
          },
          async *missed({ since }) {
            for (const event of listed) {
              if (event.created * 1_000 >= since.getTime()) {
                yield event;
              }
            }
          },
          follow: { customer: { look, everyone: () => ids } },
        },
      },
    });

    worker.start({ look: "20ms", atOnce: 10 });

    return worker;
  });

  const times: number[] = [];

  const deliver = async (event: Listed) => {
    const body = JSON.stringify(event);

    const headers = await shop.spec.proof.sign(
      { headers: new Headers(), body, now: Date.now() },
      secret,
    );

    const request = new Request("http://localhost/", {
      method: "POST",
      body,
      headers,
    });

    const start = performance.now();
    const { status } = await relay.jobs.webhooks.stripe(request);

    times.push(performance.now() - start);
    count.refused += status === 200 ? 0 : 1;
  };

  const change = async () => {
    for (let round = 0; round < events / SENDERS; round += 1) {
      const customer = `cus_${Math.floor(Math.random() * CUSTOMERS)}`;

      theirs.set(customer, (theirs.get(customer) ?? 0) + 1);

      const event = {
        id: `evt_${listed.length}`,
        type: "invoice.paid",
        // Two hours ago, so that a found one is late and no longer on its way.
        created: Math.floor(Date.now() / 1_000) - 7_200,
        data: { object: { customer } },
      };

      listed.push(event);

      if (Math.random() < LOST) {
        count.lost += 1;
        continue;
      }

      await deliver(event);
      await deliver(event);
    }
  };

  const readLeft = async () => {
    const { rows } = await pool.query<{ left: number }>(
      "select count(*)::int as left from jobs where state <> 'DONE' and run_at <= now() + interval '1 minute'",
    );

    return rows[0]?.left ?? 0;
  };

  const settle = async () => {
    while ((await readLeft()) > 0) {
      await sleep(50);
    }
  };

  try {
    const start = Date.now();

    await Promise.all(Array.from({ length: SENDERS }, change));

    const took = Date.now() - start;

    await settle();
    await relay.jobs.webhooks.again({ since: new Date(start - DAY) });
    await settle();
    await Promise.all(workers.map(({ stop }) => stop()));

    const { rows } = await pool.query<{ done: number; different: number }>(
      "select count(*)::int as done, count(distinct id)::int as different from done",
    );

    const sorted = times.toSorted((one, other) => one - other);

    return {
      ...count,
      sent: listed.length,
      done: rows[0]?.done,
      different: rows[0]?.different,
      stale: ids.filter((id) => ours.get(id) !== theirs.get(id)).length,
      requestsPerSecond: Math.round((times.length / took) * 1_000),
      medianMs: pickAt(sorted, 0.5),
      slowestMs: pickAt(sorted, 0.99),
    };
  } finally {
    await Promise.all(workers.map(({ stop }) => stop()));
    await pool.end();
  }
};
