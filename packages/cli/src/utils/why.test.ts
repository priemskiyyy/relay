import { openShop } from "src/testing/openShop.fixture";
import { beforeAll, beforeEach, expect, test } from "vitest";

const { relay, sql, type, ask, work } = await openShop("why");
const { mails, photos } = relay.jobs;
const none: { tx: "none" } = { tx: "none" };

const aText: unknown = expect.any(String);
const aNumber: unknown = expect.any(Number);
const neverOrdered: unknown = expect.stringMatching(/^It was never ordered/);

beforeAll(() => () => sql.end());

beforeEach(async () => {
  await sql`truncate jobs restart identity`;
});

test("it waits for its next try", async () => {
  await mails.letter({ to: "ada" }, none);

  await work(async () => {
    throw new Error("connect ECONNREFUSED smtp.shop.test\n  at a line");
  });
  await sql`update jobs set run_at = now() + interval '38.5 seconds'`;

  const answer = [
    "mails.letter #1, key ada",
    "  waits for its try number 2, in 38 seconds",
    "  the last reason: connect ECONNREFUSED smtp.shop.test",
    "ends with 0",
  ];

  expect(await type(["why", "mails.letter", "ada"])).toEqual(answer);
  expect(await type(["why", "mails.letter", "#1"])).toEqual(answer);
  // Somebody who types the old name means this one.
  expect(await type(["why", "mails.hello", "ada"])).toEqual(answer);
});

test("it is due, and nobody is there", async () => {
  await mails.note({ to: "ada" }, none);
  await sql`update jobs set run_at = now() - interval '3 days'`;

  expect(await type(["why", "mails.note", "#1"])).toEqual([
    "mails.note #1",
    "  was due 3 days ago, and none of its kind is running. Does a machine do `mails`?",
    "ends with 0",
  ]);
});

test("its lane is full, or others are before it", async () => {
  await photos.resize.many(
    ["7", "7", "7", "7", "8"].map((album) => ({ album })),
    none,
  );
  await sql`update jobs set run_at = now() - interval '61 seconds'`;
  await sql`update jobs set state = 'RUNNING', leased_until = now() + interval '20 seconds' where nth(id) = 1`;

  expect(await type(["why", "photos.resize", "#4"])).toEqual([
    "photos.resize #4",
    "  was due 1 minute ago, and 2 in its lane are before it",
    "ends with 0",
  ]);

  await sql`update jobs set state = 'RUNNING', leased_until = now() + interval '20 seconds' where nth(id) = 2`;

  expect(await type(["why", "photos.resize", "#4"])).toEqual([
    "photos.resize #4",
    '  was due 1 minute ago, and its lane "7" is full: 2 of 2 are running',
    "ends with 0",
  ]);
  expect(await type(["why", "photos.resize", "#5"])).toEqual([
    "photos.resize #5",
    "  was due 1 minute ago, and 0 in its lane are before it",
    "ends with 0",
  ]);
});

test("those that are stored under a name of before are before it, too", async () => {
  await mails.letter.many(
    ["ada", "bob", "cyd", "dan"].map((to) => ({ to })),
    none,
  );
  await sql`update jobs set run_at = now() - interval '1 minute'`;
  // An old version has ordered these, and no worker has renamed them yet.
  await sql`update jobs set task = 'mails.hello' where nth(id) < 4`;
  await sql`update jobs set state = 'RUNNING', leased_until = now() + interval '1 hour' where nth(id) = 1`;

  expect(await type(["why", "mails.letter", "dan"])).toEqual([
    "mails.letter #4, key dan",
    "  was due 1 minute ago, and 2 in its lane are before it",
    "ends with 0",
  ]);
});

test("a worker that is gone fills no lane, and a lane is only a text", async () => {
  const album = "\u001B[2J";

  await photos.resize.many([{ album }, { album }, { album }], none);
  await sql`update jobs set run_at = now() - interval '61 seconds'`;
  await sql`update jobs set state = 'RUNNING', leased_until = now() - interval '50 minutes' where nth(id) < 3`;

  expect(await type(["why", "photos.resize", "#3"])).toEqual([
    "photos.resize #3",
    "  was due 1 minute ago, and none of its kind is running. Does a machine do `photos`?",
    "ends with 0",
  ]);

  await sql`update jobs set leased_until = now() + interval '1 minute' where nth(id) < 3`;

  expect((await type(["why", "photos.resize", "#3"]))[1]).toBe(
    '  was due 1 minute ago, and its lane " [2J" is full: 2 of 2 are running',
  );
});

test("after its last try nobody takes it again", async () => {
  await mails.letter({ to: "ada" }, none);

  for (const [attempt, text] of [
    [3, "another one takes it in 20 seconds"],
    [4, "it fails for good in 20 seconds, because this is its last try"],
  ] satisfies [number, string][]) {
    await sql`update jobs set state = 'RUNNING', attempt = ${attempt}, leased_until = now() + interval '20.5 seconds'`;

    expect((await type(["why", "mails.letter", "ada"]))[1]).toBe(
      `  is running, its try number ${attempt}. If its worker is gone, ${text}`,
    );
  }
});

test("a key that is free again finds nothing, and the answer says so", async () => {
  await mails.reminder({ to: "ada" }, none);
  await work(async () => {
    throw new Error("no answer");
  });
  await sql`update jobs set state = 'STOPPED', key = null, ended_at = now()`;

  const [first, end] = await type(["why", "mails.reminder", "ada"]);

  expect(first).toBe(
    'mails.reminder has none with the key or the id "ada". It was never ordered, or its transaction was rolled back, or it is over: its key is free then, and only its id finds it.',
  );
  expect(end).toBe("ends with 1");
  expect((await type(["why", "mails.reminder", "#1"])).at(-1)).toBe(
    "ends with 0",
  );
});

test("it is running, or lost its worker", async () => {
  await mails.note({ to: "ada" }, none);
  await sql`update jobs set state = 'RUNNING', attempt = 2, leased_until = now() + interval '20.5 seconds'`;

  expect(await type(["why", "mails.note", "#1"])).toEqual([
    "mails.note #1",
    "  is running, its try number 2. If its worker is gone, another one takes it in 20 seconds",
    "ends with 0",
  ]);

  await sql`update jobs set leased_until = now() - interval '5 hours'`;

  expect(await type(["why", "mails.note", "#1"])).toEqual([
    "mails.note #1",
    "  lost its worker, and nobody has taken it for 5 hours. Does a machine do `mails`?",
    "ends with 0",
  ]);
});

test("it is over", async () => {
  await mails.letter.many([{ to: "ada" }, { to: "bob" }], none);
  await work(async () => {});
  await sql`update jobs set ended_at = now() - interval '26 hours'`;
  await sql`update jobs set state = 'STOPPED', reason = 'the order is gone' where key = 'bob'`;

  expect(await type(["why", "mails.letter", "ada"])).toEqual([
    "mails.letter #1, key ada",
    "  is done for 1 day, with its try number 1",
    "ends with 0",
  ]);
  expect(await type(["why", "mails.letter", "bob"])).toEqual([
    "mails.letter #2, key bob",
    "  failed for good 1 day ago, with its try number 1. `relay replay mails.letter #2` takes it again, and `relay dismiss mails.letter #2` lets it be",
    "  the last reason: the order is gone",
    "ends with 0",
  ]);

  const [bob] = await mails.letter.failed();

  await mails.letter.dismiss(bob?.id ?? "");

  expect(await type(["why", "mails.letter", "bob"])).toEqual([
    "mails.letter #2, key bob",
    "  failed for good 1 day ago, with its try number 1, and somebody dismissed it",
    "  the last reason: the order is gone",
    "ends with 0",
  ]);
});

test("the key of one is the id of another", async () => {
  await mails.letter({ to: "ada" }, none);

  const [{ id } = { id: "" }] = await sql<{ id: string }[]>`
    select id::text as id from jobs`;

  await mails.letter({ to: id }, none);

  const lines = await type(["why", "mails.letter", id]);

  expect(lines.filter((line) => line.startsWith("mails.letter"))).toEqual([
    "mails.letter #1, key ada",
    "mails.letter #2, key #1",
  ]);
});

test("a webhook is found by its sender and its id, and a look by whom it is about", async () => {
  const file = '{"id":"cus_1","total":20}';
  const to = ["--to", "http://localhost:3000"];

  for (const event of ["invoice.paid", "customer.created"]) {
    await type(
      ["hooks", "send", "stripe", event, "-", "--id", `evt_${event}`, ...to],
      { file },
    );
  }

  await sql`update jobs set run_at = now() - interval '61 seconds'`;

  const nobody =
    "  was due 1 minute ago, and none of its kind is running. Does a machine do `webhooks`?";

  expect(await type(["why", "webhooks", "stripe:evt_invoice.paid"])).toEqual([
    "webhooks #1, key stripe:evt_invoice.paid",
    nobody,
    "ends with 0",
  ]);

  expect(
    await type(["why", "webhooks.follow", "stripe.customer:cus_1"]),
  ).toEqual([
    "webhooks.follow #2, key stripe.customer:cus_1",
    nobody,
    "ends with 0",
  ]);
});

test("nothing is there, or the name is wrong", async () => {
  await mails.note({ to: "ada" }, none);

  for (const which of [
    "#2",
    "1",
    "ada",
    "0",
    "9".repeat(30),
    "1; drop table jobs",
  ]) {
    expect(await type(["why", "mails.note", which])).toEqual([
      `mails.note has none with the key or the id "${which}". It was never ordered, or its transaction was rolled back, or it is done and forgotten.`,
      "ends with 1",
    ]);
  }

  // Another kind of job has this id.
  expect((await type(["why", "mails.letter", "#1"])).at(-1)).toBe(
    "ends with 1",
  );

  expect(await type(["why", "mail.note", "1"])).toEqual([
    [
      'relay: no job is called "mail.note". There are:',
      "  mails.letter",
      "  mails.note",
      "  mails.reminder",
      "  mails.welcome",
      "  mails.digest",
      "  photos.resize",
      "  webhooks",
      "  webhooks.follow",
      "  webhooks.everyone",
      "  webhooks.again",
      "  webhooks.missed",
    ].join("\n"),
    "ends with 2",
  ]);

  for (const words of [[], ["mails.note"], ["mails.note", "1", "2"]]) {
    expect(await type(["why", ...words])).toEqual([
      "relay: write `relay why <job> <key or id>`.",
      "ends with 2",
    ]);
  }
});

test("a program reads the same, and more about each", async () => {
  await mails.letter({ to: "ada" }, none);

  const [{ id } = { id: "" }] = await sql<{ id: string }[]>`
    select id::text as id from jobs`;

  await mails.letter({ to: id }, none);

  await sql`update jobs set state = 'STOPPED', attempt = 3, ended_at = now(), reason = ${"gone\n  at a line"} where nth(id) = 1`;

  expect(await ask(["why", "mails.hello", id])).toEqual([
    {
      ok: true,
      job: "mails.letter",
      found: [
        {
          id: "#1",
          task: "mails.letter",
          key: "ada",
          lane: aText,
          state: "STOPPED",
          attempt: 3,
          ended: aNumber,
          reason: "gone\n  at a line",
          why: "failed for good 0 seconds ago, with its try number 3. `relay replay mails.letter #1` takes it again, and `relay dismiss mails.letter #1` lets it be",
        },
        expect.objectContaining({ id: "#2", key: "#1", state: "WAITING" }),
      ],
      next: [],
    },
    "ends with 0",
  ]);
});

test("a program reads why there is none", async () => {
  expect(await ask(["why", "mails.letter", "bob"])).toEqual([
    {
      ok: false,
      job: "mails.letter",
      found: [],
      missing: neverOrdered,
      next: [],
    },
    "ends with 1",
  ]);
});
