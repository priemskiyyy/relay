import { simulate } from "@priemskiyyy/relay/testing";
import type { Services } from "src/services";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, expect, test, vi } from "vitest";

// The shop reads them when its first file is read.
vi.stubEnv("SHOP_DATABASE_URL", await createDatabase("shop_attack"));
vi.stubEnv("SHOP_STRIPE_SECRETS", "whsec_a-test");
vi.stubEnv("SHOP_RESEND_SECRETS", "whsec_YS1zZWNyZXQ=");

const { sql } = await import("src/sql");
const { relay } = await import("src/relay");
const { work } = await import("src/work");
const { createOrders } = await import("src/createOrders");

afterAll(() => sql.end());

const world = () => {
  const sent = new Set<string>();

  const mail: Services["mail"] = {
    send: async ({ key }) => {
      sent.add(key);
    },
    block: async () => {},
  };

  const photos = { resize: async () => {}, count: async () => {} };

  return { sent, mail, photos, db: createOrders(sql) };
};

const app = simulate(relay, { world, work, tx: "real" });

test("whatever goes wrong, one email, and the invoice is in the table", async () => {
  await app.attack({
    act: async ({ jobs }) => {
      await sql`truncate orders`;
      await sql`insert into orders (id, email) values ('o1', 'ada@shop.test')`;
      await jobs.billing.sendInvoice({ order: { id: "o1" } }, { tx: "none" });
    },
    check: async ({ world: { sent } }) => {
      expect(sent.size).toBe(1);
      expect(
        await sql`select id from orders where invoiced_at is not null`,
      ).toEqual([{ id: "o1" }]);
    },
  });
});
