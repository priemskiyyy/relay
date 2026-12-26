import { FIRST_JOB } from "src/testing/firstJob.fixture";
import { memory } from "src/testing/memory";
import type { Ending } from "src/types/Ending";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { every } from "src/utils/every";
import { getRelayError } from "src/utils/getRelayError.fixture";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { openShop } from "src/utils/shop.fixture";
import { expect, test, vi } from "vitest";
import { z } from "zod";

const invoice = { order: { id: "1" } };

test("a try that fails waits longer each time, is kept, and can be replayed", async () => {
  const { store, jobs, relay, createWork } = openShop();
  const { sendInvoice } = jobs.billing;
  const tries: { attempt: number; isLast: boolean }[] = [];
  const mail = { isDown: true };

  const worker = relay.worker(
    createWork({
      sendInvoice: async (_, { job: { attempt, isLast } }) => {
        tries.push({ attempt, isLast });

        if (mail.isDown) {
          throw new Error("mail is down");
        }
      },
    }),
  );

  await sendInvoice(invoice, { tx: "none" });
  await worker.drain();

  // It waits for a minute, and then for 90 seconds, because `longest` is less than two minutes.
  for (const [early, late] of [
    ["59s", "1s"],
    ["89s", "1s"],
  ] satisfies [`${number}s`, `${number}s`][]) {
    store.advance(early);
    expect(await worker.drain()).toBe(0);
    store.advance(late);
    expect(await worker.drain()).toBe(1);
  }

  expect(tries).toEqual([
    { attempt: 1, isLast: false },
    { attempt: 2, isLast: false },
    { attempt: 3, isLast: true },
  ]);

  const failed = await sendInvoice.failed();

  expect(failed).toEqual([
    {
      id: FIRST_JOB,
      key: "1",
      input: invoice,
      attempt: 3,
      reason: "mail is down",
      at: new Date(await store.now()),
    },
  ]);

  mail.isDown = false;
  expect(await sendInvoice.replay(failed[0]?.id ?? "")).toBe(1);
  expect(await worker.drain()).toBe(1);
  expect(await sendInvoice.failed()).toEqual([]);
});

test("what failed can be dismissed, and then nobody does it any more", async () => {
  const { store, jobs, relay, createWork } = openShop();
  const { sendInvoice } = jobs.billing;

  const worker = relay.worker(
    createWork({ sendInvoice: async (_, { fail }) => fail("no order") }),
  );

  await sendInvoice(invoice, { tx: "none" });
  await worker.drain();

  const [failed] = await sendInvoice.failed();

  expect(await sendInvoice.dismiss("2")).toBe(0);
  expect(await sendInvoice.dismiss(failed?.id ?? "")).toBe(1);
  expect(await sendInvoice.failed()).toEqual([]);
  expect(await sendInvoice.replay()).toBe(0);

  // It is the same order, and somebody has decided about it.
  expect(await sendInvoice(invoice, { tx: "none" })).toEqual({
    status: "duplicate",
  });
  expect(await store.due(["billing.sendInvoice"])).toEqual([]);
});

test("jobs that failed together do not all come back together", async () => {
  const chances = [0, 0.5, 0.999];
  const store = memory();
  const begun = await store.now();
  const seconds: number[] = [];

  const { jobs, worker: createWorker } = new Relay({
    store: { ...store, chance: () => chances.shift() ?? 0 },
    jobs: {
      one: job({ input: z.object({}), retry: { times: 1, first: "20s" } }),
    },
  });

  const worker = createWorker({
    one: async (_, { job: { isLast } }) => {
      if (!isLast) {
        throw new Error("the service is down");
      }

      seconds.push(((await store.now()) - begun) / 1_000);
    },
  });

  await jobs.one.many([{}, {}, {}], { tx: "none" });
  await store.advanceTo("1m", worker.drain);

  // Never sooner than it says, and up to a quarter later.
  expect(seconds).toEqual([20, 22.5, 24.995]);
});

test("without a chance of its own a store has the one of everybody", async () => {
  const { chance, ...store } = memory();
  const random = vi.spyOn(Math, "random").mockReturnValue(0.5);

  const { jobs, worker } = new Relay({
    store,
    jobs: {
      one: job({ input: z.object({}), retry: { times: 1, first: "20s" } }),
    },
  });

  await jobs.one({}, { tx: "none" });
  await worker({
    one: async () => {
      throw new Error("the service is down");
    },
  }).drain();
  random.mockRestore();

  store.advance("22s");
  expect(await store.due(["one"])).toEqual([]);
  store.advance("500ms");
  expect(await store.due(["one"])).toEqual(["one"]);
  expect(chance?.()).toBe(0);
});

test("the id is the same in every try", async () => {
  const { store, jobs, relay, createWork } = openShop();
  const ids = new Set<string>();

  await jobs.billing.sendInvoice(invoice, { tx: "none" });

  const worker = relay.worker(
    createWork({
      sendInvoice: async (_, { job: { id } }) => {
        ids.add(id);

        throw new Error("again");
      },
    }),
  );

  await store.advanceTo("10m", worker.drain);
  expect([...ids]).toEqual([FIRST_JOB]);
});

test("later costs no try", async () => {
  const { store, jobs, relay, createWork } = openShop();
  const attempts: number[] = [];

  await jobs.billing.sendInvoice(invoice, { tx: "none" });

  const worker = relay.worker(
    createWork({
      sendInvoice: async (_, { job: { attempt }, later }) => {
        attempts.push(attempt);

        if (attempts.length < 5) {
          later("1h");
        }
      },
    }),
  );

  await store.advanceTo("1d", worker.drain);
  expect(attempts).toEqual([1, 1, 1, 1, 1]);
  expect(await jobs.billing.sendInvoice.failed()).toEqual([]);
});

test("fail and later count, also when the handler catches them", async () => {
  const { store, jobs, relay, createWork } = openShop();
  const caught: unknown[] = [];

  await jobs.billing.sendInvoice(invoice, { tx: "none" });
  await relay
    .worker(
      createWork({
        sendInvoice: async (_, { fail }) => {
          try {
            fail("the order is gone\0");
          } catch (error) {
            caught.push(error);
          }
        },
      }),
    )
    .drain();

  expect(await jobs.billing.sendInvoice.failed()).toEqual([
    {
      id: FIRST_JOB,
      key: "1",
      input: invoice,
      attempt: 1,
      reason: "the order is gone\ufffd",
      at: new Date(await store.now()),
    },
  ]);
  expect(caught).toHaveLength(1);
});

test("whatever is thrown becomes a reason", async () => {
  const thrown: unknown[] = [
    new Error("half of an emoji \ud83d"),
    "a text",
    undefined,
    Object.create(null),
    new TypeError(),
    // What Node gives when no address of a host answers.
    Object.assign(new AggregateError([]), { code: "ECONNREFUSED" }),
  ];

  const store = memory();

  const jobs = {
    one: job({
      input: z.object({ index: z.number() }),
      retry: { times: 0 },
    }),
  };

  const relay = new Relay({ store, jobs });

  await relay.jobs.one.many(
    thrown.map((_, index) => ({ index })),
    { tx: "none" },
  );
  await relay
    .worker({
      one: async ({ index }) => {
        throw thrown[index];
      },
    })
    .drain();

  const failed = await relay.jobs.one.failed();

  expect(failed.map(({ reason }) => reason)).toEqual([
    "half of an emoji \ufffd",
    "a text",
    "undefined",
    "something was thrown that has no text",
    "TypeError",
    "ECONNREFUSED",
  ]);
});

test("finish saves the rows and the end together", async () => {
  const { store, jobs, relay, createWork } = openShop();
  const rows: string[] = [];
  const database = { isBroken: true };

  await jobs.billing.sendInvoice(invoice, { tx: "none" });

  const worker = relay.worker(
    createWork({
      sendInvoice: async ({ order: { id } }, { finish }) => {
        await finish(async (tx) => {
          rows.push(id);
          tx.undo.push(() => rows.pop());

          if (database.isBroken) {
            throw new Error("broken");
          }
        });

        throw new Error("too late to matter");
      },
    }),
  );

  await worker.drain();
  expect(rows).toEqual([]);

  database.isBroken = false;
  await store.advanceTo("1h", worker.drain);
  expect(rows).toEqual(["1"]);
  expect(await jobs.billing.sendInvoice.failed()).toEqual([]);
});

test("a try that takes too long is over, and its late finish saves nothing", async () => {
  const store = memory();

  const slow = job({
    input: z.object({}),
    timeout: "10ms",
    retry: { times: 0 },
  });

  const relay = new Relay({ store, jobs: { slow } });
  const late = Promise.withResolvers<{ code: string; message: string }>();
  const over = Promise.withResolvers<void>();
  const rows: string[] = [];

  await relay.jobs.slow({}, { tx: "none" });
  await relay
    .worker({
      slow: async (_, { signal, finish }) => {
        await new Promise((resolve) => {
          signal.addEventListener("abort", resolve);
        });
        await over.promise;
        late.resolve(getRelayError(finish(async () => rows.push("late"))));
      },
    })
    .drain();

  over.resolve();

  const { code, message } = await late.promise;

  expect(code).toBe("LOST_JOB");
  expect(message).toContain("no longer yours");
  expect(rows).toEqual([]);
  expect(await relay.jobs.slow.failed()).toEqual([
    {
      id: FIRST_JOB,
      key: null,
      input: {},
      attempt: 1,
      reason: "took longer than 10ms",
      at: new Date(await store.now()),
    },
  ]);
});

test("a job is held a little longer than its timeout", async () => {
  const store = memory();
  const slow = job({ input: z.object({}), timeout: "1m" });
  const relay = new Relay({ store, jobs: { slow } });
  const due: string[][] = [];

  const worker = relay.worker({
    slow: async () => {
      store.advance("64s");
      due.push(await store.due(["slow"]));
      store.advance("2s");
      due.push(await store.due(["slow"]));
    },
  });

  await relay.jobs.slow({}, { tx: "none" });
  await worker.drain();

  expect(due).toEqual([[], ["slow"]]);
});

test("an input that no longer fits is kept with the reason", async () => {
  const { store, jobs } = openShop();

  await jobs.billing.sendInvoice(invoice, { tx: "none" });

  const relay = new Relay({
    store,
    jobs: {
      billing: {
        sendInvoice: job({ input: z.object({ customer: z.string() }) }),
      },
    },
  });

  await relay.worker({ billing: { sendInvoice: async () => {} } }).drain();

  const [failed] = await relay.jobs.billing.sendInvoice.failed();

  expect(failed?.reason).toContain("The input no longer fits: customer: ");
});

test("around sees every try and its end", async () => {
  const { jobs, relay, createWork } = openShop();
  const seen: [string, string, number, Ending["kind"]][] = [];

  await jobs.billing.sendInvoice(invoice, { tx: "none" });
  await relay
    .worker(createWork({}), {
      around: async ({ name, id, attempt }, run) => {
        const ending = await run();

        seen.push([name, id, attempt, ending.kind]);

        return ending;
      },
    })
    .drain();

  expect(seen).toEqual([["billing.sendInvoice", FIRST_JOB, 1, "DONE"]]);
});

test("a schedule has one run, at its time", async () => {
  const { store, relay, createWork } = openShop();
  const runs: string[] = [];

  const work = createWork({
    remindUnpaid: async ({ at }) => {
      runs.push(at.toISOString());
    },
  });

  const machines = [relay.worker(work), relay.worker(work)];

  await store.advanceTo("3d", () =>
    Promise.all(machines.map((worker) => worker.drain())),
  );

  expect(runs).toEqual([
    "2026-01-01T08:00:00.000Z",
    "2026-01-02T08:00:00.000Z",
    "2026-01-03T08:00:00.000Z",
  ]);
});

test("a run that was missed is done late, and once", async () => {
  const { store, relay, createWork } = openShop();
  const runs: string[] = [];

  const worker = relay.worker(
    createWork({
      remindUnpaid: async ({ at }) => {
        runs.push(at.toISOString());
      },
    }),
  );

  await worker.drain();
  store.advance("10d");
  await worker.drain();

  expect(runs).toEqual(["2026-01-01T08:00:00.000Z"]);
});

test("a run that failed is tried again, although the next one is planned", async () => {
  const store = memory();
  const runs: number[] = [];

  const jobs = {
    sync: every("10m", { retry: { times: 1, first: "15m", longest: "15m" } }),
  };

  const relay = new Relay({ store, jobs });

  const worker = relay.worker({
    sync: async ({ at }, { job: { attempt } }) => {
      if (at.getTime() === Date.UTC(2026, 0, 1, 0, 10)) {
        runs.push(attempt);

        throw new Error("no");
      }
    },
  });

  await store.advanceTo("1h", worker.drain);

  expect(runs).toEqual([1, 2]);
  expect(await relay.jobs.sync.failed()).toHaveLength(1);
});

test("now runs a schedule at once, besides its plan", async () => {
  const { store, jobs, relay, createWork } = openShop();
  const runs: string[] = [];

  expect(await jobs.billing.remindUnpaid.now()).toEqual({ status: "queued" });
  await relay
    .worker(
      createWork({
        remindUnpaid: async ({ at }) => {
          runs.push(at.toISOString());
        },
      }),
    )
    .drain();

  expect(runs).toEqual(["2026-01-01T00:00:00.000Z"]);
  expect(await store.waiting()).toEqual([
    { task: "billing.remindUnpaid", count: 1 },
  ]);
});

test("no kind of job waits for another one for ever", async () => {
  const names = ["a", "b", "c"];
  const store = memory();
  const input = z.object({});

  const relay = new Relay({
    store,
    jobs: { a: job({ input }), b: job({ input }), c: job({ input }) },
  });

  for (const call of [relay.jobs.a, relay.jobs.c]) {
    await call.many(
      Array.from({ length: 50 }, () => ({})),
      { tx: "none" },
    );
  }

  const seen: string[] = [];

  const note = (name: string) => async () => {
    seen.push(name);
  };

  const worker = relay.worker({ a: note("a"), b: note("b"), c: note("c") });

  await worker.drain();

  const first = names.map(
    (name) => seen.slice(0, 40).filter((one) => one === name).length,
  );

  expect(first).toEqual([20, 0, 20]);
});

test("work under an old name is done under the new one", async () => {
  const { store, jobs } = openShop();
  const ids: string[] = [];

  await jobs.billing.sendInvoice(invoice, { tx: "none" });

  const relay = new Relay({
    store,
    jobs: {
      mail: {
        invoice: job({
          input: z.object({ order: z.object({ id: z.string() }) }),
          unique: { by: ({ order: { id } }) => id, until: "forever" },
          was: ["billing.sendInvoice"],
        }),
      },
    },
  });

  expect(await relay.jobs.mail.invoice(invoice, { tx: "none" })).toEqual({
    status: "duplicate",
  });

  const worker = relay.worker({
    mail: {
      invoice: async ({ order: { id } }) => {
        ids.push(id);
      },
    },
  });

  await worker.drain();
  await jobs.billing.sendInvoice({ order: { id: "2" } }, { tx: "none" });
  await store.advanceTo("2m", worker.drain);

  expect(ids).toEqual(["1", "2"]);
});

test("a worker without a handler is refused at once", () => {
  const { relay } = openShop();

  expect(() =>
    callUntyped(relay.worker, { billing: { sendInvoice: async () => {} } }),
  ).toThrow("Nobody does billing.remindUnpaid");
});

/** A schedule at nine, and a machine with the old version, for which it is at ten. */
const openDeploy = () => {
  const store = memory();
  const runs: string[] = [];

  const open = (at: "09:00" | "10:00") =>
    new Relay({
      store,
      jobs: { sync: every("day", { at, zone: "UTC" }) },
    }).worker({
      sync: async (run) => {
        runs.push(run.at.toISOString().slice(0, 16));
      },
    });

  return { store, runs, old: open("10:00"), next: open("09:00") };
};

test("a deploy that changes a schedule loses no run, also in its last minute", async () => {
  const { store, runs, old, next } = openDeploy();

  store.advance("539m");
  await next.drain();
  store.advance("30s");
  // This takes the run at nine away.
  await old.drain();
  await store.advanceTo("23h", next.drain);

  expect(runs).toEqual(["2026-01-01T09:00", "2026-01-01T10:00"]);
});

test("a plan that another version took away is there again after a minute", async () => {
  const { store, old, next } = openDeploy();

  await next.drain();
  await old.drain();
  store.advance("1m");
  await next.drain();

  const plans = await store.list({ task: "sync", state: "WAITING" });

  expect(plans.map(({ input }) => input)).toEqual([
    { at: Date.UTC(2026, 0, 1, 9) },
  ]);
});

test("the first wait may be longer than a minute", async () => {
  const store = memory();
  const minutes: number[] = [];
  const begun = await store.now();

  const relay = new Relay({
    store,
    jobs: {
      one: job({ input: z.object({}), retry: { times: 2, first: "10m" } }),
    },
  });

  const worker = relay.worker({
    one: async () => {
      minutes.push(((await store.now()) - begun) / 60_000);

      throw new Error("not yet");
    },
  });

  await relay.jobs.one({}, { tx: "none" });
  await store.advanceTo("1h", worker.drain);

  expect(minutes).toEqual([0, 10, 20]);
});

test("a job may be tried more often than a number can double", async () => {
  const store = memory();

  const relay = new Relay({
    store,
    jobs: {
      one: job({ input: z.object({}), retry: { times: 1_100, first: "0s" } }),
    },
  });

  const worker = relay.worker({
    one: async () => {
      throw new Error("no");
    },
  });

  await relay.jobs.one({}, { tx: "none" });
  await worker.drain();

  expect(await relay.jobs.one.failed()).toEqual([
    {
      id: FIRST_JOB,
      key: null,
      input: {},
      attempt: 1_101,
      reason: "no",
      at: new Date(await store.now()),
    },
  ]);
});

test("handlers may be the methods of a class", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { mails: { hello: job({ input: z.object({ to: z.string() }) }) } },
  });

  class Mails {
    sent: string[] = [];

    async hello({ to }: { to: string }) {
      this.sent.push(to);
    }
  }

  const mails = new Mails();

  await relay.jobs.mails.hello({ to: "Ada" }, { tx: "none" });
  await relay.worker({ mails }).drain();

  expect(mails.sent).toEqual(["Ada"]);
});

test("an error without a message has its name as the reason", async () => {
  class MailDown extends Error {
    override name = "MailDown";
  }

  const relay = new Relay({
    store: memory(),
    jobs: { one: job({ input: z.object({}), retry: { times: 0 } }) },
  });

  await relay.jobs.one({}, { tx: "none" });
  await relay
    .worker({
      one: async () => {
        throw new MailDown();
      },
    })
    .drain();

  expect(await relay.jobs.one.failed()).toMatchObject([{ reason: "MailDown" }]);
});
