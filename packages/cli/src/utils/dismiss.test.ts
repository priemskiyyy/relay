import { openShop } from "src/testing/openShop.fixture";
import { beforeAll, beforeEach, expect, test } from "vitest";

const { relay, sql, type, ask, work } = await openShop("dismiss");
const { mails } = relay.jobs;
const none: { tx: "none" } = { tx: "none" };

const readStates = async () => {
  const rows = await sql<{ state: string }[]>`
    select state from jobs order by jobs.id`;

  return rows.map(({ state }) => state);
};

beforeAll(() => () => sql.end());

beforeEach(async () => {
  await sql`truncate jobs restart identity`;
  await mails.letter.many(
    ["ada", "bob", "cyd", "dan"].map((to) => ({ to })),
    none,
  );
  await sql`update jobs set state = 'STOPPED', ended_at = now(), reason = case nth(id) when 2 then 'no answer' else 'the order is gone' end where nth(id) < 4`;
});

const REASONS = [
  "3 failed for good:",
  "  2  the order is gone (first: ada)",
  "  1  no answer (first: bob)",
];

const QUESTION = "Dismiss them? Nobody can take them again. [y/N] ";

test("it shows the reasons, asks, and then nobody does them", async () => {
  expect(await type(["dismiss", "mails.letter"], { answer: "n" })).toEqual([
    ...REASONS,
    QUESTION,
    "Nothing has changed.",
    "ends with 0",
  ]);
  expect(await readStates()).toEqual([
    "STOPPED",
    "STOPPED",
    "STOPPED",
    "WAITING",
  ]);

  expect(await type(["dismiss", "mails.letter"], { answer: "y" })).toEqual([
    ...REASONS,
    QUESTION,
    "3 dismissed.",
    "ends with 0",
  ]);
  expect(await readStates()).toEqual(["DONE", "DONE", "DONE", "WAITING"]);

  let done = 0;

  await work(async () => {
    done += 1;
  });

  // Only the one that had not failed.
  expect(done).toBe(1);
});

test("what fails while it asks was not shown, and stays", async () => {
  const fail = () =>
    sql`update jobs set state = 'STOPPED', ended_at = now(), reason = 'the order is gone' where nth(id) = 4`;

  expect(
    await type(["dismiss", "mails.letter"], { answer: "y", meanwhile: fail }),
  ).toEqual([...REASONS, QUESTION, "3 dismissed.", "ends with 0"]);
  expect(await readStates()).toEqual(["DONE", "DONE", "DONE", "STOPPED"]);
});

test("a reason under two names is one reason", async () => {
  await sql`update jobs set task = 'mails.hello' where nth(id) = 1`;

  expect(await type(["dismiss", "mails.letter", "--yes"])).toEqual([
    ...REASONS,
    "3 dismissed.",
    "ends with 0",
  ]);
  expect(await readStates()).toEqual(["DONE", "DONE", "DONE", "WAITING"]);
});

test("one that somebody stopped by hand has no reason, and is dismissed too", async () => {
  await sql`update jobs set reason = null where nth(id) = 2`;

  expect(await type(["dismiss", "mails.letter", "--yes"])).toEqual([
    "3 failed for good:",
    "  2  the order is gone (first: ada)",
    "  1  no reason (first: bob)",
    "3 dismissed.",
    "ends with 0",
  ]);
  expect(await readStates()).toEqual(["DONE", "DONE", "DONE", "WAITING"]);
});

test("those with a reason", async () => {
  expect(
    await type(["dismiss", "mails.letter", "--reason", "gone", "--yes"]),
  ).toEqual([
    "2 failed for good:",
    "  2  the order is gone (first: ada)",
    "2 dismissed.",
    "ends with 0",
  ]);
  expect(await readStates()).toEqual(["DONE", "STOPPED", "DONE", "WAITING"]);
});

test("one by its key", async () => {
  const dismissBob = () => type(["dismiss", "mails.letter", "bob"]);

  expect(await dismissBob()).toEqual([
    "mails.letter #2, key bob",
    "  failed with: no answer",
    "1 dismissed.",
    "ends with 0",
  ]);
  expect(await dismissBob()).toEqual([
    'mails.letter has none with the key or the id "bob" that failed for good.',
    "-> `relay why mails.letter bob` says how it is",
    "ends with 1",
  ]);
  expect(await readStates()).toEqual(["STOPPED", "DONE", "STOPPED", "WAITING"]);
});

test("a program reads how many it was", async () => {
  expect(await ask(["dismiss", "mails.letter", "--yes"])).toEqual([
    {
      ok: true,
      job: "mails.letter",
      failed: 3,
      reasons: [
        { reason: "the order is gone", count: 2, first: "ada" },
        { reason: "no answer", count: 1, first: "bob" },
      ],
      dismissed: 3,
      next: [],
    },
    "ends with 0",
  ]);
  expect(await ask(["dismiss", "mails.letter", "ada"])).toEqual([
    {
      ok: false,
      job: "mails.letter",
      failed: 0,
      reasons: [],
      dismissed: 0,
      next: ["`relay why mails.letter ada` says how it is"],
    },
    "ends with 1",
  ]);
});

test("doctor has nothing to say any more", async () => {
  const readFindings = async () => {
    const lines = await type(["doctor"]);

    return lines.filter((line) => line.startsWith("FAILED"));
  };

  expect(await readFindings()).toHaveLength(1);
  await type(["dismiss", "mails.letter", "--yes"]);
  expect(await readFindings()).toEqual([]);
});

test("without a job it says how it is written", async () => {
  expect(await type(["dismiss"])).toEqual([
    "relay: write `relay dismiss <job> [key or id]`.",
    "ends with 2",
  ]);
});
