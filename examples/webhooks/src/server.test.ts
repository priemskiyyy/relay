import { stripe } from "@priemskiyyy/dock/stripe";
import { createWebhook } from "@priemskiyyy/dock/testing";
import type { TransactionSql } from "postgres";
import type { Services } from "src/services";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, expect, test, vi } from "vitest";

// The app connects to what is written there when its first file is read.
vi.stubEnv("APP_DATABASE_URL", await createDatabase("webhooks"));

const { sql } = await import("src/sql");
const { relay } = await import("src/relay");
const { server } = await import("src/server");
const { work } = await import("src/work");

const sent: string[] = [];

const services: Services = {
  stripe: { planOf: async () => "pro", async *listEvents() {} },
  db: {
    savePlan: (tx: TransactionSql, { id, plan }) =>
      tx`insert into customers (id, plan) values (${id}, ${plan}) on conflict (id) do update set plan = excluded.plan`,
    async *customerIds() {},
  },
  mail: {
    send: async ({ subject }) => {
      sent.push(subject);
    },
  },
};

afterAll(() => sql.end());

const send = async (request: Request) => {
  const answer = await server.request(request);

  return answer.text();
};

test("a webhook goes through the server into the database, and a worker does it once", async () => {
  const worker = relay.worker(work(services));

  const request = await createWebhook(stripe({ secrets: ["only-for-tests"] }), {
    type: "invoice.paid",
    data: { customer: "cus_1", total: 500 },
    url: "http://localhost/webhooks/stripe",
  });

  const forged = new Request(request.clone(), {
    headers: { "stripe-signature": "t=1,v1=00" },
  });

  expect(await send(request.clone())).toBe('{"answer":"queued"}');
  expect(await send(request)).toBe('{"answer":"duplicate"}');

  expect(await send(forged)).toBe(
    '{"answer":"refused","reason":"wrong signature"}',
  );

  worker.start();

  await expect.poll(() => sent).toEqual(["Thank you for 5 €"]);

  await expect
    .poll(() => sql`select id, plan from customers`)
    .toEqual([{ id: "cus_1", plan: "pro" }]);

  await worker.stop();
});

test("Meta asks with GET first, and is answered", async () => {
  const answer = await server.request(
    "/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=only-for-tests&hub.challenge=42",
  );

  expect(await answer.text()).toBe("42");
});
