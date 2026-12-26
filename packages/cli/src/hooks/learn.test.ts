import { runInNewContext } from "node:vm";
import { createShop } from "src/hooks/shop.fixture";
import { expect, test } from "vitest";
import { z } from "zod";

const invoices = [
  { id: "in_1", customer: "cus_1", total: 20, note: null, lines: [{ a: 5 }] },
  { id: "in_2", customer: "cus_2", total: 5, note: "Hi", lines: [] },
  { id: "in_3", customer: "cus_2", total: 5, lines: [{ a: 1.5 }] },
];

const toEvent = (type: string, object: object) => ({
  id: "evt_1",
  type,
  created: 1,
  data: { object },
});

const learn = async (input: unknown, ...more: string[]) => {
  const text = typeof input === "string" ? input : JSON.stringify(input);
  const { run } = createShop({ input: text });

  const { output } = await run(
    ...["hooks", "learn", "invoice.paid", "--json", ...more],
  );

  return z
    .object({ ok: z.boolean(), code: z.string(), next: z.array(z.string()) })
    .parse(JSON.parse(output));
};

/** What was written, as the schema that somebody gets who copies it. */
const toSchema = (code: string) => {
  const read: unknown = runInNewContext(`({ ${code} })`, { z });

  return z.object({ "invoice.paid": z.instanceof(z.ZodType) }).parse(read)[
    "invoice.paid"
  ];
};

test("writes the smallest schema that takes them all", async () => {
  const { code } = await learn(invoices);
  const schema = toSchema(code);

  for (const invoice of invoices) {
    expect(schema.safeParse(invoice).success).toBe(true);
  }

  expect(schema.safeParse({ ...invoices[0], total: "5" }).success).toBe(false);
  expect(schema.safeParse({ ...invoices[0], id: null }).success).toBe(false);

  expect(code).toBe(`"invoice.paid": z.object({
  id: z.string(),
  customer: z.string(),
  total: z.number(),
  note: z.string().nullable().optional(),
  lines: z.array(z.object({
    a: z.number(),
  })),
}),`);
});

test("takes events as Stripe writes them, one page of its list, and leaves out other types", async () => {
  const page = {
    object: "list",
    data: [
      toEvent("invoice.paid", { total: 5 }),
      toEvent("customer.created", { email: "ada@shop.test" }),
    ],
  };

  const { code } = await learn(page);

  expect(code).toBe('"invoice.paid": z.object({\n  total: z.number(),\n}),');
});

test("takes one event in each line", async () => {
  const lines = [{ total: 5 }, { total: null }].map((one) =>
    JSON.stringify(toEvent("invoice.paid", one)),
  );

  const { code } = await learn(`${lines.join("\n")}\n`);

  expect(code).toContain("total: z.number().nullable(),");
});

test("takes only what you use, also from a list, and says what is in none of them", async () => {
  const { ok, code, next } = await learn(
    invoices,
    "--only",
    "customer, lines.a, card.brand",
  );

  expect(ok).toBe(false);
  expect(next).toContain("No event has: card.brand");

  expect(code).toBe(`"invoice.paid": z.object({
  customer: z.string(),
  lines: z.array(z.object({
    a: z.number(),
  })),
}),`);
});

test("tells words that come again, and never closes the list", async () => {
  const { code } = await learn(
    ["paid", "open", "paid", "past_due", "open", "paid"].map((status) => ({
      status,
      name: "Ada Lovelace",
      reason: "Ada said so",
    })),
  );

  expect(code).toContain("status: z.string(), // so far: open, paid, past_due");
  // Somebody's name does not belong into your code.
  expect(code).not.toContain("Ada");
  expect(
    toSchema(code).safeParse({ status: "new", name: "", reason: "" }).success,
  ).toBe(true);
});

test("a word that somebody has chosen is no such word", async () => {
  const { code } = await learn(
    ["ada", "ada", "bob", "ada", "bob"].map((login) => ({
      login,
      user: { type: "user", nick: login },
      cancelReason: "too_expensive",
    })),
  );

  expect(code).not.toContain("ada");
  expect(code).toContain("type: z.string(), // so far: user");
  expect(code).toContain("cancelReason: z.string(), // so far: too_expensive");
});

test("events of Standard Webhooks, whatever stands in them", async () => {
  // As Resend and Clerk write them.
  const bounced = { email_id: "e1", to: ["ada@shop.test"] };
  const user = { object: "user", id: "user_1" };

  const written = await Promise.all(
    [bounced, user].map((data) =>
      learn({ type: "invoice.paid", object: "event", data }),
    ),
  );

  for (const [at, data] of [bounced, user].entries()) {
    const schema = toSchema(written[at]?.code ?? "");

    expect(schema.parse(data)).toEqual(data);
  }

  const { ok } = await learn(
    { type: "invoice.paid", data: bounced },
    "--only",
    "to",
  );

  expect(ok).toBe(true);
});

test("events of Twilio, which come as a list", async () => {
  const type = "com.twilio.messaging.message.failed";
  const data = { messageSid: "SM1", errorCode: 30_003 };
  const event = { specversion: "1.0", id: "EZ1", source: "/AC1", type, data };

  const { run } = createShop({ input: JSON.stringify([event, event]) });
  const { output } = await run("hooks", "learn", type, "--only", "errorCode");

  expect(output).toContain(`"${type}": z.object({`);
  expect(output).toContain("errorCode: z.number()");
  expect(output).not.toContain("specversion");
});

test("two kinds in one place", async () => {
  const { code } = await learn([{ to: 5 }, { to: "x" }, { to: true }]);

  expect(code).toContain("to: z.union([z.string(), z.number(), z.boolean()]),");
});

test("what it cannot know, and names that are none", async () => {
  const { code } = await learn({ "a-b": [], none: null, 'x"y': 1 });
  const schema = toSchema(code);

  expect(code).toContain('"a-b": z.array(z.unknown()),');
  expect(code).toContain("none: z.null(),");
  expect(schema.safeParse({ "a-b": [], none: null, 'x"y': 1 }).success).toBe(
    true,
  );
});

test("says when nobody says what it is", async () => {
  const { next } = await learn({ total: 5 });

  expect(next.join("\n")).toContain("each was read as what stands in one");
});

test("says of which type they are, when it is another one", async () => {
  const { next } = await learn([
    toEvent("invoice.payed", { total: 5 }),
    toEvent("invoice.created", { total: 5 }),
    toEvent("invoice.payed", { total: 6 }),
  ]);

  expect(next[0]).toBe(
    "None of them says that it is an invoice.paid. They say: invoice.payed, invoice.created. So each was read as what stands in one",
  );
});

test.each([[[]], [""]])("nothing in %j", async (input) => {
  const text = JSON.stringify(input);
  const { run } = createShop({ input: input === "" ? "" : text });

  expect((await run("hooks", "learn", "invoice.paid")).isOk).toBe(false);
});

test("writes what stands around the events, when you ask for that", async () => {
  const events = [
    { ...toEvent("invoice.paid", { total: 5 }), account: "acct_1" },
    { ...toEvent("invoice.paid", { total: 7 }), account: "acct_2" },
  ];

  const { code } = await learn(events, "--envelope", "--only", "account");

  expect(code).toBe("envelope: z.object({\n  account: z.string(),\n}),");
});

test("nothing stands around what is only the data, and around the events of some", async () => {
  const input = JSON.stringify(invoices);
  const { run } = createShop({ input });

  const { code, output } = await run(
    ...["hooks", "learn", "invoice.paid", "--envelope"],
  );

  expect(code).toBe(2);
  expect(output).toContain("nothing stands around these events");

  const issue = { type: "Issue", action: "create", data: { title: "x" } };
  const other = createShop({ input: JSON.stringify(issue) });

  expect(
    await other.run("hooks", "learn", "Issue.create", "--envelope"),
  ).toMatchObject({ code: 2 });
});
