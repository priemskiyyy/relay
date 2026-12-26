import { stripe } from "@priemskiyyy/dock/stripe";
import { createWebhook } from "@priemskiyyy/dock/testing";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, beforeEach, expect, test, vi } from "vitest";

// The shop connects to what is written there when its first file is read.
vi.stubEnv("SHOP_DATABASE_URL", await createDatabase("shop"));
vi.stubEnv("SHOP_STRIPE_SECRETS", "whsec_new,whsec_old");
vi.stubEnv("SHOP_RESEND_SECRETS", "whsec_YS1zZWNyZXQ=");

const { sql } = await import("src/sql");
const { server } = await import("src/server");
const { createOrders } = await import("src/createOrders");
const { startWork } = await import("src/startWork");

const sent: string[] = [];

const services = {
  mail: {
    send: async ({ to, subject }: { to: string; subject: string }) => {
      sent.push(`${subject} to ${to}`);
    },
    block: async () => {},
  },
  db: createOrders(sql),
  photos: { resize: async () => {}, count: async () => {} },
};

beforeEach(async () => {
  sent.length = 0;
  await sql`truncate jobs, orders`;
});

afterAll(() => sql.end());

const order = (id: string) =>
  server.request("/orders", {
    method: "POST",
    body: JSON.stringify({ id, email: "ada@shop.test" }),
  });

test("an order brings an invoice, and both are written together", async () => {
  const worker = startWork(services, { only: "billing" });

  expect((await order("o1")).status).toBe(201);
  await expect.poll(() => sent).toEqual(["Your invoice to ada@shop.test"]);

  await expect
    .poll(() => sql`select id from orders where invoiced_at is not null`)
    .toMatchObject([{ id: "o1" }]);

  // The second one fails, because the order is there already, and brings no second invoice.
  expect((await order("o1")).status).toBe(500);
  await worker.stop();
  expect(sent).toHaveLength(1);
  expect(
    await sql`select state from jobs where task = 'billing.sendInvoice'`,
  ).toMatchObject([{ state: "DONE" }]);
});

test("a payment that Stripe tells twice is written once", async () => {
  const worker = startWork(services, { only: "webhooks" });

  // The old secret still counts, while Stripe learns the new one.
  const request = await createWebhook(stripe({ secrets: ["whsec_old"] }), {
    type: "invoice.paid",
    at: new Date("2026-01-01T09:00:00Z"),
    data: { metadata: { order: "o2" } },
    url: "http://localhost/webhooks/stripe",
  });

  const send = async () => {
    const response = await server.request(request.clone());
    const answer: unknown = await response.json();

    return answer;
  };

  await order("o2");

  expect(await send()).toEqual({ answer: "queued" });
  expect(await send()).toEqual({ answer: "duplicate" });

  await expect
    .poll(() => sql`select id, paid_at from orders where paid_at is not null`)
    .toEqual([{ id: "o2", paid_at: new Date("2026-01-01T09:00:00Z") }]);

  await worker.stop();
});
