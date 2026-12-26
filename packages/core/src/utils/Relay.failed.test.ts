import { FIRST_JOB, withFirstJob } from "src/testing/firstJob.fixture";
import { memory } from "src/testing/memory";
import { simulate } from "src/testing/simulate";
import type { Handler } from "src/types/Handler";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { WorkerOptions } from "src/types/WorkerOptions";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";

type Mail = Handler<{ to: string }, MemoryTransaction>;

const input = z.object({ to: z.string() });
const jobs = { mail: job({ input, retry: { times: 1, first: "1s" } }) };

const refuse: Mail = async () => {
  throw new TypeError("no answer from smtp");
};

const openMails = () => {
  const store = memory();

  return { store, relay: new Relay({ jobs, store }) };
};

/** One mail, for an hour, and what is written to the console meanwhile. */
const send = async (mail: Mail, options?: WorkerOptions) => {
  const { store, relay } = openMails();
  const worker = relay.worker({ mail }, options);

  await relay.jobs.mail({ to: "ada" }, { tx: "none" });
  await worker.drain();
  await store.advanceTo("1h", worker.drain);
};

/** What is written to the console during one test. */
const said: unknown[][] = [];

beforeEach(() => {
  said.length = 0;
  vi.spyOn(console, "error").mockImplementation((...given) => {
    said.push(given);
  });
});

test("a job that failed for good is written to the console, once and with its reason alone", async () => {
  await send(refuse);

  // An error of a client often has the request in it, with its key.
  expect(said).toEqual([
    [withFirstJob("relay: mail #1 failed for good: no answer from smtp")],
  ]);
});

test("what is thrown after finish is written with its reason alone, too", async () => {
  await send(async (_, { finish }) => {
    await finish(async () => {});

    throw Object.assign(new Error("no answer from smtp"), {
      request: { headers: { authorization: "Bearer the-key" } },
    });
  });

  expect(said).toEqual([
    [
      withFirstJob(
        'relay: trouble during "run" of mail #1: This came after `finish`, when the job was over, so it is not tried again: no answer from smtp',
      ),
    ],
  ]);
});

test("a try that is not the last one says nothing", async () => {
  const { store, relay } = openMails();
  const worker = relay.worker({ mail: refuse });

  await relay.jobs.mail({ to: "ada" }, { tx: "none" });
  await worker.drain();
  expect(said).toEqual([]);

  await store.advanceTo("1h", worker.drain);
  expect(said).toHaveLength(1);
});

test("onError is given the error itself, and then the console says nothing", async () => {
  const smtp = new TypeError("no answer from smtp");
  const heard: unknown[] = [];

  const mail: Mail = async () => {
    throw smtp;
  };

  await send(mail, { onError: (...given) => heard.push(given) });

  expect(heard).toEqual([
    [smtp, { during: "job", job: { name: "mail", id: FIRST_JOB } }],
  ]);
  expect(heard).toHaveProperty("0.0", smtp);
  expect(said).toEqual([]);
});

test("what `fail` says is told as an error", async () => {
  const heard: unknown[] = [];

  await send(async (_, { fail }) => fail("ada is gone"), {
    onError: (...given) => heard.push(given),
  });

  expect(heard).toEqual([
    [
      new Error("ada is gone"),
      { during: "job", job: { name: "mail", id: FIRST_JOB } },
    ],
  ]);
});

test("what `fail` says counts, and not what is thrown after it", async () => {
  const heard: string[] = [];

  const mail: Mail = async (_, { fail }) => {
    try {
      fail("ada is gone");
    } catch {
      throw new Error("another one");
    }
  };

  await send(mail, { onError: (error) => heard.push(String(error)) });

  expect(heard).toEqual(["Error: ada is gone"]);
});

test("an input that no longer fits is told too", async () => {
  const { store, relay } = openMails();

  await relay.jobs.mail({ to: "ada" }, { tx: "none" });

  const changed = new Relay({
    store,
    jobs: { mail: job({ input: z.object({ address: z.string() }) }) },
  });

  await changed.worker({ mail: async () => {} }).drain();

  expect(said).toHaveLength(1);
  expect(said).toHaveProperty(
    "0.0",
    expect.stringContaining("The input no longer fits"),
  );
});

test("a turn that somebody else has now is not over, so nothing is told", async () => {
  const { store } = openMails();

  const relay = new Relay({
    jobs,
    store: { ...store, end: async () => false },
  });

  await relay.jobs.mail({ to: "ada" }, { tx: "none" });
  await relay.worker({ mail: async (_, { fail }) => fail("gone") }).drain();

  expect(said).toEqual([]);
});

test("a machine that dies in the last try is told by whoever looks next, and once", async () => {
  const { store, relay } = openMails();
  const worker = relay.worker({ mail: refuse });

  const die = () =>
    store.take({
      ...{ task: "mail", limit: 1, lease: 1_000, most: 2, perLane: null },
    });

  await relay.jobs.mail({ to: "ada" }, { tx: "none" });
  await die();
  store.advance("2s");
  await die();
  expect(said).toEqual([]);

  store.advance("2s");
  await worker.drain();
  await store.advanceTo("1h", worker.drain);

  expect(said).toEqual([
    [
      withFirstJob(
        "relay: mail #1 failed for good: WORKER_LOST: the worker that had its last try never came back",
      ),
    ],
  ]);
});

test("it is told when it is saved, and not before", async () => {
  const { store } = openMails();
  const state = { isAway: true };
  const heard: string[] = [];

  const relay = new Relay({
    jobs,
    store: {
      ...store,
      end: async (...given) => {
        if (state.isAway) {
          state.isAway = false;

          throw new Error("the database is away");
        }

        return store.end(...given);
      },
    },
  });

  const worker = relay.worker(
    { mail: async (_, { fail }) => fail("ada is gone") },
    {
      onError: (error, { during }) => heard.push(`${during}: ${String(error)}`),
    },
  );

  await relay.jobs.mail({ to: "ada" }, { tx: "none" });
  await worker.drain();

  expect(heard).toEqual([
    "run: Error: the database is away",
    "job: Error: ada is gone",
  ]);
});

test("a simulation is quiet: there jobs fail on purpose", async () => {
  const { relay } = openMails();

  const app = simulate(relay, {
    world: () => ({}),
    work: () => ({ mail: refuse }),
  });

  await app.jobs.mail({ to: "ada" }, { tx: "none" });
  await app.run();
  await app.advance("1h");
  expect(await app.jobs.mail.failed()).toHaveLength(1);

  await app.attack({
    act: async ({ jobs: { mail } }) => {
      await mail({ to: "ada" }, { tx: "none" });
    },
    check: () => {},
  });

  expect(said).toEqual([]);
});
