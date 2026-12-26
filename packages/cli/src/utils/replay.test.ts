import { openShop } from "src/testing/openShop.fixture";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";

const { relay, sql, type, ask, work } = await openShop("replay");
const { mails } = relay.jobs;
const none: { tx: "none" } = { tx: "none" };

const readWaiting = async () => {
  const rows = await sql<{ id: string }[]>`
    select nth(id)::text as id from jobs where state = 'WAITING' order by jobs.id`;

  return rows.map(({ id }) => id).join();
};

beforeAll(() => () => sql.end());

beforeEach(async () => {
  await sql`truncate jobs restart identity`;
  await mails.note.many(
    ["ada", "bob", "cyd", "dan"].map((to) => ({ to })),
    none,
  );
  await sql`update jobs set state = 'STOPPED', ended_at = now(), reason = case nth(id) when 2 then '100% no answer_' else 'the order is gone' end where nth(id) < 4`;
});

const REASONS = [
  "3 failed for good:",
  "  2  the order is gone (first: #1)",
  "  1  100% no answer_ (first: #2)",
];

test("it shows the reasons, asks, and takes them again", async () => {
  expect(await type(["replay", "mails.note"], { answer: "y" })).toEqual([
    ...REASONS,
    "Take them again? [y/N] ",
    "3 waiting again.",
    "ends with 0",
  ]);
  expect(await readWaiting()).toBe("1,2,3,4");
});

test("anything but a yes is a no", async () => {
  for (const answer of ["", "n", "no", "yikes"]) {
    expect(await type(["replay", "mails.note"], { answer })).toEqual([
      ...REASONS,
      "Take them again? [y/N] ",
      "Nothing has changed.",
      "ends with 0",
    ]);
  }

  expect(await type(["replay", "mails.note"])).toEqual([
    ...REASONS,
    "relay: nobody is here to answer. Add `--yes`.",
    "ends with 2",
  ]);
  expect(await readWaiting()).toBe("4");
});

test("those with a reason, as it is written", async () => {
  expect(
    await type(["replay", "mails.note", "--reason", "0% no answer_", "--yes"]),
  ).toEqual([
    "1 failed for good:",
    "  1  100% no answer_ (first: #2)",
    "1 waiting again.",
    "ends with 0",
  ]);
  expect(await readWaiting()).toBe("2,4");

  // It is a text, and no pattern of any kind.
  for (const reason of ["the%gone", "the.*gone"]) {
    expect(
      await type(["replay", "mails.note", "--reason", reason, "--yes"]),
    ).toEqual([
      "No mails.note has failed for good, or not with this reason.",
      "ends with 0",
    ]);
  }

  expect(await readWaiting()).toBe("2,4");
});

test("an empty reason is no reason to take them all", async () => {
  expect(await type(["replay", "mails.note", "--reason", "", "--yes"])).toEqual(
    ["relay: the `--reason` is empty.", "ends with 2"],
  );
  expect(await readWaiting()).toBe("4");
});

test("one by its key, and none when two could be meant", async () => {
  await sql`truncate jobs restart identity`;
  await mails.letter.many([{ to: "ada" }, { to: "bob" }], none);

  const [{ id } = { id: "" }] = await sql<{ id: string }[]>`
    select id::text as id from jobs where key = 'ada'`;

  await mails.letter({ to: id }, none);
  await sql`update jobs set state = 'STOPPED', ended_at = now(), reason = 'gone'`;

  expect(await type(["replay", "mails.letter", id])).toEqual([
    [
      'relay: "#1" is the key of one and the id of another. Say it in the other way:',
      "  mails.letter #1, key ada",
      "  mails.letter #3, key #1",
    ].join("\n"),
    "ends with 2",
  ]);
  expect(await readWaiting()).toBe("");

  expect(await type(["replay", "mails.letter", "ada"])).toEqual([
    "mails.letter #1, key ada",
    "  failed with: gone",
    "1 waiting again.",
    "ends with 0",
  ]);

  // Now only one of the two has failed.
  expect((await type(["replay", "mails.letter", id]))[0]).toBe(
    "mails.letter #3, key #1",
  );
  expect(await readWaiting()).toBe("1,3");
});

test("what failed under a name of before", async () => {
  await sql`truncate jobs restart identity`;
  await mails.letter.many([{ to: "ada" }, { to: "bob" }, { to: "cyd" }], none);
  await sql`update jobs set state = 'STOPPED', ended_at = now(), reason = 'gone'`;
  await sql`update jobs set task = 'mails.hello' where nth(id) < 3`;

  expect((await type(["replay", "mails.letter", "#1"])).at(-2)).toBe(
    "1 waiting again.",
  );
  expect(await type(["replay", "mails.letter", "--yes"])).toEqual([
    "2 failed for good:",
    "  2  gone (first: bob)",
    "2 waiting again.",
    "ends with 0",
  ]);
  expect(await readWaiting()).toBe("1,2,3");
});

test("one", async () => {
  expect(await type(["replay", "mails.note", "#3"])).toEqual([
    "mails.note #3",
    "  failed with: the order is gone",
    "1 waiting again.",
    "ends with 0",
  ]);
  expect(await type(["replay", "mails.note", "#3"])).toEqual([
    'mails.note has none with the key or the id "#3" that failed for good.',
    "-> `relay why mails.note #3` says how it is",
    "ends with 1",
  ]);
  expect(await readWaiting()).toBe("3,4");
});

test("many reasons", async () => {
  await sql`insert into jobs (task, input, state, reason) select 'mails.note', '{}', 'STOPPED', 'no order ' || lpad(number::text, 4, '0') from generate_series(1, 1200) as number`;

  const lines = await type(["replay", "mails.note", "--yes"]);

  expect(lines).toHaveLength(14);
  expect(lines.slice(0, 3)).toEqual([
    "1,203 failed for good:",
    "  2  the order is gone (first: #1)",
    "  1  100% no answer_ (first: #2)",
  ]);
  expect(lines.slice(-3)).toEqual([
    "  and 1,192 other reasons. `--reason <text>` takes those with this text",
    "1,203 waiting again.",
    "ends with 0",
  ]);
});

test("a webhook is taken again too", async () => {
  await sql`truncate jobs`;
  await sql`insert into jobs (task, key, input, state, reason) values ('webhooks', 'stripe:evt_1', '{"sender":"stripe","id":"evt_1","type":"invoice.paid","at":"2026-01-01T00:00:00Z","data":{"total":20}}', 'STOPPED', 'another shape')`;

  expect(await type(["replay", "webhooks", "--yes"])).toEqual([
    "1 failed for good:",
    "  1  another shape (first: stripe:evt_1)",
    "1 waiting again.",
    "ends with 0",
  ]);

  let done = 0;

  await work(async () => {
    done += 1;
  });

  expect(done).toBe(1);
});

test("what cannot be meant is refused, and nothing changes", async () => {
  for (const [words, message] of [
    [[], "write `relay replay <job> [key or id]`."],
    [["mails.note", "1", "2"], "write `relay replay <job> [key or id]`."],
    [
      ["mails.note", "1", "--reason", "gone"],
      "one job, or all with a `--reason`, and not both.",
    ],
    [["mails.note", "--id", "1", "--yes"], "Unknown option '--id'"],
    [["mails", "--yes"], 'no job is called "mails"'],
  ] satisfies [string[], string][]) {
    expect(await type(["replay", ...words])).toEqual([
      expect.stringContaining(`relay: ${message}`),
      "ends with 2",
    ]);
  }

  expect(await readWaiting()).toBe("4");
});

test("a program is never asked, and reads why they failed", async () => {
  const reasons = [
    { reason: "the order is gone", count: 2, first: "#1" },
    { reason: "100% no answer_", count: 1, first: "#2" },
  ];

  expect(await ask(["replay", "mails.note"])).toEqual([
    {
      ok: false,
      error: "nobody is here to answer. Add `--yes`.",
      job: "mails.note",
      failed: 3,
      reasons,
      again: 0,
      next: [],
    },
    "ends with 2",
  ]);
  expect(await readWaiting()).toBe("4");

  expect(await ask(["replay", "mails.note", "--yes"])).toEqual([
    {
      ok: true,
      job: "mails.note",
      failed: 3,
      reasons,
      again: 3,
      next: [],
    },
    "ends with 0",
  ]);
  expect(await readWaiting()).toBe("1,2,3,4");

  expect(await ask(["replay", "mails.note", "--yes"])).toEqual([
    { ok: true, job: "mails.note", failed: 0, reasons: [], again: 0, next: [] },
    "ends with 0",
  ]);
});

test("when it breaks, it says how many are waiting again", async () => {
  await sql.unsafe(`
    create or replace function refuse() returns trigger language plpgsql as $$ begin raise exception 'the connection is gone'; end $$;
    create or replace trigger refuse before update on jobs for each row when (nth(old.id) = 3) execute function refuse();
  `);

  const words = ["replay", "mails.note", "--reason", "the order", "--yes"];

  expect(await ask(words)).toEqual([
    {
      ok: false,
      error: "0 of 2 waiting again, and then: the connection is gone",
      job: "mails.note",
      failed: 2,
      reasons: [{ reason: "the order is gone", count: 2, first: "#1" }],
      again: 0,
      next: [],
    },
    "ends with 2",
  ]);
  expect(await readWaiting()).toBe("4");

  expect(await type(words)).toEqual([
    "2 failed for good:",
    "  2  the order is gone (first: #1)",
    "relay: 0 of 2 waiting again, and then: the connection is gone",
    "ends with 2",
  ]);

  expect(await type(["replay", "mails.note", "#3"])).toEqual([
    "mails.note #3",
    "  failed with: the order is gone",
    "relay: the connection is gone",
    "ends with 2",
  ]);

  await sql`drop trigger refuse on jobs`;
});

test("all of a job are taken at once, and it still says how many when it breaks", async () => {
  await sql.unsafe(`
    create or replace function refuse() returns trigger language plpgsql as $$ begin raise exception 'the connection is gone'; end $$;
    create or replace trigger refuse before update on jobs for each row when (nth(old.id) = 3) execute function refuse();
  `);

  // Somebody holds one of them. So the others come first, and that one alone.
  const holder = await sql.reserve();

  await holder`begin`;
  await holder`select id from jobs where nth(id) = 3 for update`;

  const asked = ask(["replay", "mails.note", "--yes"]);

  await vi.waitFor(async () => expect(await readWaiting()).toBe("1,2,4"));
  await holder`rollback`;
  holder.release();

  expect(await asked).toMatchObject([
    {
      ok: false,
      error: "2 of 3 waiting again, and then: the connection is gone",
      failed: 3,
      again: 2,
    },
    "ends with 2",
  ]);

  await sql`drop trigger refuse on jobs`;
});

test("a program takes one", async () => {
  const one = {
    job: "mails.note",
    failed: 1,
    reasons: [{ reason: "the order is gone", count: 1, first: "#3" }],
    again: 1,
    next: [],
  };

  expect(await ask(["replay", "mails.note", "#3"])).toEqual([
    { ok: true, ...one },
    "ends with 0",
  ]);

  expect(await ask(["replay", "mails.note", "#3"])).toEqual([
    {
      ...one,
      ok: false,
      failed: 0,
      reasons: [],
      again: 0,
      next: ["`relay why mails.note #3` says how it is"],
    },
    "ends with 1",
  ]);
  expect(await readWaiting()).toBe("3,4");
});

test("a program reads all reasons, and not only those that fit on a screen", async () => {
  await sql`insert into jobs (task, input, state, reason) select 'mails.note', '{}', 'STOPPED', 'no order ' || number from generate_series(1, 20) as number`;

  const all: unknown = expect.objectContaining({ length: 22 });

  expect(await ask(["replay", "mails.note", "--yes"])).toMatchObject([
    {
      failed: 23,
      reasons: all,
      again: 23,
    },
    "ends with 0",
  ]);
});
