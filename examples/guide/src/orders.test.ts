import { job, Relay } from "@priemskiyyy/relay";
import { postgres } from "@priemskiyyy/relay-postgres";
import connect from "postgres";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";

const sql = connect(await createDatabase("orders"), { onnotice: () => {} });

const relay = new Relay({
  store: postgres({ sql }),
  jobs: {
    billing: {
      sendInvoice: job({
        input: z.object({ order: z.object({ id: z.string() }) }),
        unique: { by: ({ order }) => order.id, until: "forever" },
      }),
    },
    calls: {
      remind: job({
        input: z.object({ call: z.string() }),
        unique: { by: ({ call }) => call, until: "started" },
      }),
    },
    photos: { resize: job({ input: z.object({ photo: z.string() }) }) },
  },
});

const { jobs } = relay;

afterAll(() => sql.end());

beforeEach(async () => {
  await sql`truncate jobs restart identity`;
});

test("when, how many, and not at all", async () => {
  const order = { id: "o1" };
  const photos = [{ photo: "1" }, { photo: "2" }];
  const christmas = new Date("2030-12-24T18:00:00Z");

  const canceled = await sql.begin(async (tx) => {
    await jobs.billing.sendInvoice({ order }, { tx, in: "1h" });
    await jobs.photos.resize({ photo: "tree" }, { tx, at: christmas });
    await jobs.photos.resize.many(photos, { tx });

    return jobs.billing.sendInvoice.cancel({ order }, { tx });
  });

  expect(canceled).toEqual({ status: "canceled" });
  expect(await sql`select count(*)::int as count from jobs`).toEqual([
    { count: 3 },
  ]);
});

test("the same order twice", async () => {
  const order = { id: "o2" };

  await jobs.billing.sendInvoice({ order }, { tx: "none" });

  const { status } = await jobs.billing.sendInvoice({ order }, { tx: "none" });

  expect(status).toBe("duplicate");
});

test("the same job at another time", async () => {
  const call = "c1";
  const monday = new Date("2030-12-23T09:00:00Z");
  const tuesday = new Date("2030-12-24T09:00:00Z");

  await jobs.calls.remind({ call }, { tx: "none", at: monday });

  await sql.begin(async (tx) => {
    await jobs.calls.remind.cancel({ call }, { tx });
    await jobs.calls.remind({ call }, { tx, at: tuesday });
  });

  expect(await sql`select run_at from jobs`).toEqual([{ run_at: tuesday }]);
});
