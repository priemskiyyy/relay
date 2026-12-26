import { every, job, Relay } from "@priemskiyyy/relay";
import { postgres } from "@priemskiyyy/relay-postgres";
import connect from "postgres";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { afterAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";

const sql = connect(await createDatabase("care"), { onnotice: () => {} });
const store = postgres({ sql });
const input = z.object({ to: z.string() });

afterAll(() => sql.end());

beforeEach(async () => {
  await sql`truncate jobs restart identity`;
});

test("what failed is kept, and tried again when somebody says so", async () => {
  const mails = { welcome: job({ input, retry: { times: 0 } }) };
  const relay = new Relay({ store, jobs: { mails } });
  const { jobs } = relay;
  const state = { isDown: true };

  const worker = relay.worker({
    mails: {
      welcome: async () => {
        if (state.isDown) {
          throw new Error("no answer from smtp");
        }
      },
    },
  });

  await jobs.mails.welcome({ to: "ada" }, { tx: "none" });
  await worker.drain();

  const failed = await jobs.mails.welcome.failed();

  const lines = failed.map(
    ({ id, at, attempt, reason }) =>
      `${id} failed at ${at.toISOString()}, in try ${attempt}: ${reason}`,
  );

  await jobs.mails.welcome.replay();

  expect(lines).toEqual([
    expect.stringMatching(
      /^[\da-f-]{36} failed at \d{4}-.*Z, in try 1: no answer from smtp$/,
    ),
  ]);
  state.isDown = false;
  expect(await worker.drain()).toBe(1);
  expect(await jobs.mails.welcome.failed()).toEqual([]);
});

test("what failed long ago is dismissed, and the rest stays", async () => {
  const unique: { by: (input: { to: string }) => string; until: "forever" } = {
    by: ({ to }) => to,
    until: "forever",
  };

  const mails = { welcome: job({ input, unique }) };
  const relay = new Relay({ store, jobs: { mails } });
  const { jobs } = relay;

  await jobs.mails.welcome.many([{ to: "ada" }, { to: "bob" }], { tx: "none" });
  await relay
    .worker({ mails: { welcome: async (_, { fail }) => fail("no address") } })
    .drain();
  await sql`update jobs set ended_at = now() - interval '2 days' where key = 'ada'`;

  const failed = await jobs.mails.welcome.failed();
  const yesterday = new Date(Date.now() - 86_400_000);
  const old = failed.filter(({ at }) => at < yesterday);

  for (const { id } of old) {
    await jobs.mails.welcome.dismiss(id);
  }

  expect(await jobs.mails.welcome.failed()).toMatchObject([
    { key: "bob", input: { to: "bob" }, reason: "no address" },
  ]);
  expect(await jobs.mails.welcome({ to: "ada" }, { tx: "none" })).toEqual({
    status: "duplicate",
  });
});

test("somebody hears of a job that failed for good", async () => {
  const mails = { welcome: job({ input, retry: { times: 1, first: "0s" } }) };
  const relay = new Relay({ store, jobs: { mails } });
  const alarms: unknown[][] = [];

  const alarm = (...given: unknown[]) => {
    alarms.push(given);
  };

  const work = {
    mails: {
      welcome: async () => {
        throw new Error("no answer from smtp");
      },
    },
  };

  const worker = relay.worker(work, {
    onError: (error, { during, job }) => {
      if (during === "job") {
        alarm(`${job.name} ${job.id} failed for good`, error);
      }
    },
  });

  await relay.jobs.mails.welcome({ to: "ada" }, { tx: "none" });
  await worker.drain();
  await worker.drain();

  expect(alarms).toEqual([
    [
      expect.stringMatching(/^mails\.welcome [\da-f-]{36} failed for good$/),
      new Error("no answer from smtp"),
    ],
  ]);
});

test("a job moves to another name, and nothing that waits is lost", async () => {
  const before = new Relay({
    store,
    jobs: { mails: { hello: job({ input }) } },
  });

  await before.jobs.mails.hello({ to: "ada" }, { tx: "none" });

  const forgetful = new Relay({ store, jobs: { letters: job({ input }) } });
  const orphans = await forgetful.orphans();

  expect(orphans).toEqual([{ task: "mails.hello", count: 1 }]);

  const relay = new Relay({
    store,
    jobs: { letters: job({ input, was: ["mails.hello"] }) },
  });

  expect(await relay.orphans()).toEqual([]);
  expect(await relay.worker({ letters: async () => {} }).drain()).toBe(1);

  const removed = await relay.forget({ after: "7d" });

  expect(removed).toBe(0);
});

test("a job that was removed leaves its next run behind, until somebody deletes it", async () => {
  const before = new Relay({
    store,
    jobs: { hello: job({ input }), remind: every("1h") },
  });

  await before
    .worker({ hello: async () => {}, remind: async () => {} })
    .drain();

  const relay = new Relay({ store, jobs: { hello: job({ input }) } });

  expect(await relay.orphans()).toEqual([{ task: "remind", count: 1 }]);

  await sql`delete from jobs where task = 'remind'`;

  expect(await relay.orphans()).toEqual([]);
});

test("old machines may still order when only new ones do the work", async () => {
  const unique: { by: (input: { to: string }) => string; until: "forever" } = {
    by: ({ to }) => to,
    until: "forever",
  };

  const before = new Relay({ store, jobs: { hello: job({ input, unique }) } });

  const relay = new Relay({
    store,
    jobs: { letters: job({ input, unique, was: ["hello"] }) },
  });

  const greeted: string[] = [];

  const greet = async ({ to }: { to: string }) => {
    greeted.push(to);
  };

  await before.jobs.hello({ to: "ada" }, { tx: "none" });
  await before.worker({ hello: greet }).drain();

  const worker = relay.worker({ letters: greet });

  await worker.drain();
  await before.jobs.hello.many([{ to: "ada" }, { to: "bob" }], { tx: "none" });
  await relay.jobs.letters.many([{ to: "ada" }, { to: "bob" }], { tx: "none" });
  // It looks for the old names once a minute, and a new worker looks at once.
  await relay.worker({ letters: greet }).drain();

  expect(greeted).toEqual(["ada", "bob"]);
});
