import { anyOrder, storm } from "@priemskiyyy/dock/testing";
import { simulate } from "@priemskiyyy/relay/testing";
import type { MemoryTransaction } from "@priemskiyyy/relay/testing";
import type { TransactionSql } from "postgres";
import { relay } from "src/relay";
import type { Services } from "src/services";
import { work } from "src/work";
import { expect, test } from "vitest";

/** Fakes that remember what they were asked. Ada has canceled, so Stripe says "free" now, whatever its events say. */
const world = () => {
  const sent = new Map<string, string>();
  const plans = new Map<string, string>();
  const listed: object[] = [];

  const mail: Services["mail"] = {
    send: async ({ subject, key }) => {
      sent.set(key, subject);
    },
  };

  const stripe: Services["stripe"] = {
    planOf: async () => "free",
    async *listEvents() {
      yield* listed;
    },
  };

  const db: Services["db"] = {
    savePlan: async (tx: TransactionSql | MemoryTransaction, { id, plan }) => {
      const before = plans.get(id);

      plans.set(id, plan);

      if ("undo" in tx) {
        tx.undo.push(() => {
          if (before === undefined) {
            plans.delete(id);
          } else {
            plans.set(id, before);
          }
        });
      }
    },
    async *customerIds() {
      yield "cus_ada";
    },
  };

  return { sent, plans, listed, mail, stripe, db };
};

const start = () => simulate(relay, { world, work });

type App = ReturnType<typeof start>;

const invoice = { customer: "cus_ada", total: 2_000 };
const about = { customer: "cus_ada" };

const events = {
  created: ({ receive }: App) =>
    receive.webhooks.stripe("customer.subscription.created", about),
  failed: ({ receive }: App) =>
    receive.webhooks.stripe("invoice.payment_failed", about),
  canceled: ({ receive }: App) =>
    receive.webhooks.stripe("customer.subscription.deleted", about),
};

test("one letter for each invoice, however often Stripe tells", async () => {
  const { receive, run, world: seen } = start();

  await receive.webhooks.stripe("invoice.paid", invoice, { times: 3 });
  await run();

  expect([...seen.sent.values()]).toEqual(["Thank you for 20 €"]);
});

test("the plan is right in every order, twice, and with one lost", async () => {
  const { stories } = await anyOrder(start, {
    events,
    check: ({ world: { plans } }) => {
      expect(plans.get("cus_ada")).toBe("free");
    },
  });

  expect(stories).toBe(18);
});

test("the plan is right after any story, however long", async () => {
  await storm(start, {
    events: {
      ...events,
      paid: ({ receive }) => receive.webhooks.stripe("invoice.paid", invoice),
    },
    check: ({ world: { plans } }) => {
      expect(plans.get("cus_ada")).toBe("free");
    },
    stories: 200,
  });
});

test("an invoice that never came is found the next day", async () => {
  const { advance, world: seen } = start();

  await advance("25h");

  seen.listed.push({
    id: "evt_lost",
    type: "invoice.paid",
    created: Date.UTC(2026, 0, 2, 6) / 1_000,
    data: { object: invoice },
  });

  await advance("2d");

  expect([...seen.sent.keys()]).toEqual(["evt_lost"]);
});

test("what nobody has signed is refused", async () => {
  const { jobs } = start();

  const answer = await jobs.webhooks.stripe(
    new Request("http://localhost/webhooks/stripe", {
      method: "POST",
      body: JSON.stringify({ id: "evt_1", type: "invoice.paid" }),
    }),
  );

  expect(answer.status).toBe(401);
  expect(await answer.json()).toEqual({
    answer: "refused",
    reason: "no signature",
  });
});

test("whatever goes wrong, one letter and the right plan", async () => {
  await start().attack({
    act: ({ receive }) => receive.webhooks.stripe("invoice.paid", invoice),
    check: ({ world: { sent, plans } }) => {
      expect(sent.size).toBe(1);
      expect(plans.get("cus_ada")).toBe("free");
    },
    troubles: 1,
  });
});

test("an issue and a message are told to the team", async () => {
  const { receive, run, world: seen } = start();

  await receive.webhooks.github("issues.opened", {
    issue: { number: 7, title: "It rains" },
  });

  await receive.webhooks.whatsapp("message.text", {
    from: "49151",
    text: { body: "Hello" },
  });

  await run();

  expect(new Set(seen.sent.values())).toEqual(
    new Set(["#7 It rains", "49151: Hello"]),
  );
});
