import { simulate } from "@priemskiyyy/relay/testing";
import type { MemoryTransaction } from "@priemskiyyy/relay/testing";
import type { TransactionSql } from "postgres";
import type { Services } from "src/services";
import { beforeEach, expect, test, vi } from "vitest";

// The shop reads them when its first file is read.
vi.stubEnv("SHOP_STRIPE_SECRETS", "whsec_a-test");
vi.stubEnv("SHOP_RESEND_SECRETS", "whsec_YS1zZWNyZXQ=");

const { relay } = await import("src/relay");
const { work } = await import("src/work");

const none: { tx: "none" } = { tx: "none" };
const order = { id: "o1" };

/** Fakes that remember what they were asked. */
const world = () => {
  const sent = new Map<string, string>();
  const invoiced: string[] = [];
  const paid: string[] = [];
  const blocked: string[] = [];

  const mail: Services["mail"] = {
    send: async ({ to, subject, key }) => {
      sent.set(key, `${subject} to ${to}`);
    },
    block: async (addresses) => {
      blocked.push(...addresses);
    },
  };

  const db: Services["db"] = {
    order: async (id) => {
      if (id === "gone") {
        return null;
      }

      return { id, customer: { email: "ada@shop.test" } };
    },
    // In a simulation the transaction is one in memory, and says what to do when it fails.
    markSent: async (tx: TransactionSql | MemoryTransaction, id) => {
      invoiced.push(id);

      if ("undo" in tx) {
        tx.undo.push(() => invoiced.pop());
      }
    },
    markPaid: async (tx: TransactionSql | MemoryTransaction, id) => {
      paid.push(id);

      if ("undo" in tx) {
        tx.undo.push(() => paid.pop());
      }
    },
  };

  const photos = { resize: async () => {}, count: async () => {} };

  return { sent, invoiced, paid, blocked, mail, db, photos };
};

const start = () => simulate(relay, { world, work });

let app: ReturnType<typeof start>;

beforeEach(() => {
  app = start();
});

test("the invoice goes out once", async () => {
  await app.jobs.billing.sendInvoice({ order }, none);

  expect(await app.jobs.billing.sendInvoice({ order }, none)).toEqual({
    status: "duplicate",
  });

  await app.run();

  expect([...app.world.sent.values()]).toEqual([
    "Your invoice to ada@shop.test",
  ]);
});

test("Stripe sends it three times, and it is paid once", async () => {
  await app.receive.webhooks.stripe(
    "invoice.paid",
    { metadata: { order: "o1" } },
    { times: 3 },
  );
  await app.run();

  expect(app.world.paid).toEqual(["o1"]);
});

test("nobody writes to an address that bounced", async () => {
  await app.receive.webhooks.resend("email.bounced", { to: ["ada@shop.test"] });
  await app.run();

  expect(app.world.blocked).toEqual(["ada@shop.test"]);
});

test("whatever goes wrong, a payment is written once", async () => {
  await app.attack({
    act: ({ receive }) =>
      receive.webhooks.stripe(
        "invoice.paid",
        { metadata: { order: "o1" } },
        { times: 2 },
      ),
    check: ({ world: { paid } }) => {
      expect(paid).toEqual(["o1"]);
    },
  });
});

test("reminds every morning", async () => {
  await app.advance("3d");

  expect(app.world.sent.size).toBe(3);
});

test("whatever goes wrong, one email and one row", async () => {
  await app.attack({
    act: ({ jobs }) => jobs.billing.sendInvoice({ order }, none),
    check: ({ world: { sent, invoiced } }) => {
      expect(sent.size).toBe(1);
      expect(invoiced).toEqual(["o1"]);
    },
  });
});

test("a job that cannot be done says why", async () => {
  await app.jobs.billing.sendInvoice({ order: { id: "gone" } }, none);
  await app.run();

  const failed = await app.jobs.billing.sendInvoice.failed();

  expect(failed.map(({ reason }) => reason)).toEqual(["the order is gone"]);
});

test("what attack says about an email without a key", async () => {
  const careless = simulate(relay, {
    world,
    work: (services) => ({
      ...work(services),
      billing: {
        ...work(services).billing,
        sendInvoice: async ({ order: { id } }, { finish }) => {
          const key = crypto.randomUUID();

          await services.db.order(id);
          await services.mail.send({ to: "ada", subject: "Invoice", key });
          await finish((tx) => services.db.markSent(tx, id));
        },
      },
    }),
  });

  const attack = careless.attack({
    act: ({ jobs }) => jobs.billing.sendInvoice({ order }, none),
    check: ({ world: { sent } }) => {
      expect(sent.size, "emails").toBe(1);
    },
  });

  await expect(attack).rejects.toThrowErrorMatchingInlineSnapshot(`
    [Error: emails: expected 2 to be 1 // Object.is equality

      1. db.order
      2. mail.send, but its answer is lost
      3. "waiting" is saved
      4. db.order
      5. mail.send
      6. finish
      7. "done" is saved]
  `);
});
