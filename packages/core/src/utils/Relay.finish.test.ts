import { setTimeout } from "node:timers/promises";
import { memory } from "src/testing/memory";
import { rollBack } from "src/testing/rollBack";
import type { MemoryStore } from "src/types/MemoryStore";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { RelayStore } from "src/types/RelayStore";
import type { Tools } from "src/types/Tools";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { expect, test } from "vitest";
import { z } from "zod";

type Handler = (
  tools: Tools<MemoryTransaction> & {
    save: (tx: MemoryTransaction) => Promise<void>;
  },
) => Promise<unknown>;

/** One job that saves one row, done for a day by this handler. The row says which try wrote it. */
const work = async (
  handler: Handler,
  open: (store: MemoryStore) => RelayStore<MemoryTransaction> = (store) =>
    store,
) => {
  const store = memory();

  const relay = new Relay({
    store: open(store),
    jobs: {
      pay: job({ input: z.object({}), timeout: "20ms", retry: { times: 1 } }),
    },
  });

  const rows: string[] = [];
  const heard: string[] = [];

  await relay.jobs.pay({}, { tx: "none" });

  const worker = relay.worker(
    {
      pay: async (_, tools) => {
        const save = async (tx: MemoryTransaction) => {
          rows.push(`try ${tools.job.attempt}`);
          tx.undo.push(() => rows.pop());
        };

        await handler({ ...tools, save });
      },
    },
    {
      onError: (error) => {
        heard.push(String(error));
      },
    },
  );

  await store.advanceTo("1d", worker.drain);

  const [failed] = await relay.jobs.pay.failed();

  return { rows, reason: failed?.reason ?? null, heard };
};

test("what fail says inside of finish counts, also when somebody catches it", async () => {
  const answer = await work(({ finish, fail, save }) =>
    finish(async (tx) => {
      await save(tx);

      try {
        fail("the order is gone");
      } catch {
        return "nobody hears of it";
      }
    }),
  );

  expect(answer).toEqual({
    rows: [],
    reason: "the order is gone",
    heard: ["Error: the order is gone"],
  });
});

test("after fail there is nothing to finish", async () => {
  const answer = await work(async ({ finish, fail, save }) => {
    try {
      fail("the order is gone");
    } catch {
      await finish(save);
    }
  });

  expect(answer).toEqual({
    rows: [],
    reason: "the order is gone",
    heard: ["Error: the order is gone"],
  });
});

test("a finish that failed is not done, also when somebody catches it", async () => {
  const answer = await work(async ({ job: { attempt }, finish, save }) => {
    await finish(async (tx) => {
      await save(tx);

      if (attempt === 1) {
        throw new Error("the connection was lost");
      }
    }).catch(() => "nobody hears of it");
  });

  expect(answer).toEqual({ rows: ["try 2"], reason: null, heard: [] });
});

test("a finish that nobody waits for is not done before it is", async () => {
  const answer = await work(async ({ job: { attempt }, finish, save }) => ({
    forgotten: finish(async (tx) => {
      await save(tx);
      await Promise.resolve();

      if (attempt === 1) {
        throw new Error("the connection was lost");
      }
    }),
  }));

  expect(answer).toEqual({ rows: ["try 2"], reason: null, heard: [] });
});

test("a second finish may do what the first one could not", async () => {
  const answer = await work(async ({ finish, save }) => {
    await finish(async () => {
      throw new Error("the connection was lost");
    }).catch(() => finish(save));
  });

  expect(answer).toEqual({ rows: ["try 1"], reason: null, heard: [] });
});

test("a save that never ends is over after the timeout of its job", async () => {
  const answer = await work(({ job: { attempt }, finish, save }) =>
    finish(async (tx) => {
      await save(tx);

      if (attempt === 1) {
        await new Promise(() => {});
      }
    }),
  );

  expect(answer).toEqual({ rows: ["try 2"], reason: null, heard: [] });
});

const ROLLED_BACK =
  "Error: Nothing was saved, although `finish` said so. Something rolled its transaction back.";

const send = async (attempt: number) => {
  if (attempt === 1) {
    throw new Error("the mail service is down");
  }
};

/** The first of its transactions, up to this many, are rolled back, and nobody says so. A raw `rollback` does that. */
const forget =
  (times: number) =>
  (store: MemoryStore): RelayStore<MemoryTransaction> => {
    const asked = { count: 0 };

    return {
      ...store,
      transaction: async <Value>(
        run: (tx: MemoryTransaction) => Promise<Value>,
      ) => {
        asked.count += 1;

        if (asked.count > times) {
          return store.transaction(run);
        }

        const answer = Promise.withResolvers<Value>();

        await rollBack(store, async (tx) => {
          answer.resolve(await run(tx));
        });

        return answer.promise;
      },
    };
  };

test("a job runs again when its transaction was rolled back and nobody said so", async () => {
  const tries: number[] = [];

  const answer = await work(({ job: { attempt }, finish, save }) => {
    tries.push(attempt);

    return finish(save);
  }, forget(1));

  expect({ ...answer, tries }).toEqual({
    rows: ["try 2"],
    reason: null,
    tries: [1, 2],
    heard: [ROLLED_BACK],
  });
});

test("a job fails when each of its transactions was rolled back and nobody said so", async () => {
  const { rows, reason, heard } = await work(
    ({ finish, save }) => finish(save),
    forget(2),
  );

  expect(rows).toEqual([]);
  expect(reason).toMatch(/^Nothing was saved, although `finish` said so/);
  expect(heard).toEqual([ROLLED_BACK, ROLLED_BACK]);
});

test("what throws after such a finish is no reason to say that the job is over", async () => {
  const answer = await work(async ({ job: { attempt }, finish, save }) => {
    await finish(save);
    await send(attempt);
  }, forget(1));

  expect(answer).toEqual({
    rows: ["try 2"],
    reason: null,
    heard: [ROLLED_BACK],
  });
});

/** A store that needs a moment to say that a job is over, as a real one does. */
const slowly = (store: MemoryStore): RelayStore<MemoryTransaction> => ({
  ...store,
  end: async (taken, ending, tx) => {
    if (tx === null) {
      await setTimeout(3);
    }

    return store.end(taken, ending, tx);
  },
});

test("what throws beside a finish keeps it from being saved, and both are tried again", async () => {
  const answer = await work(async ({ job: { attempt }, finish, save }) =>
    Promise.all([
      finish(async (tx) => {
        await save(tx);
        await setTimeout(1);
      }),
      send(attempt),
    ]),
  );

  expect(answer).toEqual({ rows: ["try 2"], reason: null, heard: [] });
});

test("a finish that begins after something threw saves nothing", async () => {
  const answer = await work(
    async ({ job: { attempt }, finish, save }) =>
      Promise.all([setTimeout(1).then(() => finish(save)), send(attempt)]),
    slowly,
  );

  expect(answer).toEqual({ rows: ["try 2"], reason: null, heard: [] });
});

test("what throws while a finish is on its way comes too late to be tried again", async () => {
  const saved = Promise.withResolvers<null>();

  const answer = await work(
    async ({ finish, save }) =>
      Promise.all([
        finish(save),
        saved.promise.then(() => {
          throw new Error("the mail service is down");
        }),
      ]),
    (store) => ({
      ...store,
      transaction: async (run) => {
        const done = await store.transaction(run);

        saved.resolve(null);
        await setTimeout(3);

        return done;
      },
    }),
  );

  expect(answer).toEqual({
    rows: ["try 1"],
    reason: null,
    heard: [
      "Error: This came after `finish`, when the job was over, so it is not tried again: the mail service is down",
    ],
  });
});
