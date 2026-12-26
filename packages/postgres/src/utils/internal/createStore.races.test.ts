import type { Order, RelayStore } from "@priemskiyyy/relay";
import type { PoolClient } from "pg";
import { Pool } from "pg";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { pg } from "src/utils/pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

const HOUR = 3_600_000;
const over = "state = 'DONE', turn = 1, ended_at = now() - interval '2 hours'";
const untils: Order["until"][] = ["done", "started", HOUR];
const opened: Pool[] = [];

const getPool = () => {
  const [pool] = opened;

  if (pool === undefined) {
    throw new Error("The pool is not open");
  }

  return pool;
};

beforeAll(async () => {
  opened.push(
    new Pool({ connectionString: await createDatabase("races"), max: 20 }),
  );
});

afterAll(() => Promise.all(opened.map((pool) => pool.end())));
beforeEach(() => getPool().query("truncate jobs restart identity"));

const createOrder = (changes: Partial<Order> = {}): Order => ({
  task: "new",
  was: [],
  key: "a",
  until: HOUR,
  lane: "",
  input: {},
  start: { kind: "now" },
  ...changes,
});

const listJobs = async () => {
  const { rows } = await getPool().query<{ job: string }>(
    "select concat_ws(' ', task, key, state) as job from jobs order by task, key, id",
  );

  return rows.map(({ job }) => job);
};

/** Waits until so many questions wait for the lock of somebody else. */
const waitForLocks = async (count: number) => {
  await expect
    .poll(
      async () => {
        const { rows } = await getPool().query(
          "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
        );

        return rows.length;
      },
      { interval: 5, timeout: 4_000 },
    )
    .toBe(count);
};

/** A rename that waits for somebody else. It gives up after 100 milliseconds, and when a busy machine looks too late, the next one starts. */
const startRename = async (
  store: RelayStore<PoolClient>,
): Promise<{ renamed: Promise<number> }> => {
  const renamed = store.rename({ from: "old", to: "new" });

  const isWaiting = await Promise.race([
    waitForLocks(1).then(() => true),
    renamed.then(() => false),
  ]);

  if (isWaiting) {
    return { renamed };
  }

  return startRename(store);
};

/** A transaction of the app that stays open for as long as `beside` takes. */
const besideTransaction = async (
  begin: (client: PoolClient) => Promise<unknown>,
  beside: (client: PoolClient) => Promise<void>,
) => {
  const client = await getPool().connect();

  try {
    await client.query("begin");
    await begin(client);
    await beside(client);
    await client.query("commit");
  } finally {
    client.release();
  }
};

test("an order whose key is over is not lost when forget is faster", async () => {
  const store = pg({ pool: getPool() });

  await store.add([createOrder()], null);
  await getPool().query(`update jobs set ${over}`);

  const ordered = Promise.withResolvers<boolean[]>();

  await besideTransaction(
    (client) => store.add([createOrder({ key: "b" })], client),
    async () => {
      // It has met the old "a", and waits for "b".
      ordered.resolve(
        store.add([createOrder(), createOrder({ key: "b" })], null),
      );
      await waitForLocks(1);
      expect(await store.forget({ before: (await store.now()) - HOUR })).toBe(
        1,
      );
    },
  );

  expect(await ordered.promise).toEqual([true, false]);
  expect(await listJobs()).toEqual(["new a WAITING", "new b WAITING"]);
});

test("of two machines that plan at once, the second one sees what the first one planned", async () => {
  const store = pg({ pool: getPool() });
  const start = await store.now();
  const [first, second] = [start + HOUR, start + 2 * HOUR];
  const plans: Promise<void>[] = [];

  await besideTransaction(
    (client) => store.add([createOrder({ key: `${first}` })], client),
    async (client) => {
      // It has looked for other plans, and waits for the key.
      plans.push(store.plan({ task: "new", at: first }));
      await waitForLocks(1);

      const late = store.plan({ task: "new", at: second });

      plans.push(late);
      await Promise.race([waitForLocks(2), late]);
      await client.query("rollback");
    },
  );
  await Promise.all(plans);

  expect(await listJobs()).toEqual([`new ${second} WAITING`]);
});

test("a rename deletes nothing for a key that is over and held by somebody", async () => {
  const store = pg({ pool: getPool() });

  await store.add([createOrder()], null);
  await getPool().query(`update jobs set ${over}`);
  await store.add([createOrder({ task: "old" })], null);

  await besideTransaction(
    (client) =>
      client.query("select 1 from jobs where task = 'new' for update"),
    async () => {
      await store.rename({ from: "old", to: "new" });
      expect(await listJobs()).toEqual(["new a DONE", "old a WAITING"]);
    },
  );

  expect(await store.rename({ from: "old", to: "new" })).toBe(1);
  expect(await listJobs()).toEqual(["new a WAITING", "new DONE"]);
});

test("many machines that rename at once lose nothing", async () => {
  const store = pg({ pool: getPool() });

  const insertMany = (task: string) =>
    getPool().query(
      `insert into jobs (task, key, until, input) select '${task}', 'k' || n, '${HOUR}', '{}' from generate_series(1, 3000) n`,
    );

  await insertMany("new");
  await getPool().query(`update jobs set ${over}`);
  await insertMany("old");

  const renameAll = () =>
    Promise.all(
      Array.from({ length: 4 }, () => store.rename({ from: "old", to: "new" })),
    );

  await renameAll();
  await renameAll();

  expect(await store.waiting()).toEqual([{ task: "new", count: 3_000 }]);
});

test("a rename goes on after its first thousand", async () => {
  const store = pg({ pool: getPool() });

  await getPool().query(
    "insert into jobs (task, input) select 'old', '{}' from generate_series(1, 2500)",
  );

  expect(await store.rename({ from: "old", to: "new" })).toBe(2_500);
  expect(await store.waiting()).toEqual([{ task: "new", count: 2_500 }]);
});

test("a rename waits for nobody, and is in nobody's way", async () => {
  const store = pg({ pool: getPool() });

  await store.add([createOrder({ task: "old", key: "b" })], null);

  await besideTransaction(
    (client) => store.add([createOrder({ was: ["old"] })], client),
    async (client) => {
      // A machine that runs the old version orders the same.
      await store.add([createOrder({ task: "old" })], null);
      // It gives up while the transaction is still open.
      expect(await store.rename({ from: "old", to: "new" })).toBe(0);

      const { renamed } = await startRename(store);

      await store.add([createOrder({ key: "b", was: ["old"] })], client);
      await renamed;
    },
  );

  await store.rename({ from: "old", to: "new" });
  expect(await listJobs()).toEqual(["new a WAITING", "new b WAITING"]);
});

test("a replay of all is in nobody's way, and leaves none out", async () => {
  const store = pg({ pool: getPool() });

  await store.add([createOrder(), createOrder({ key: "b" })], null);
  await getPool().query("update jobs set state = 'STOPPED', turn = 1");
  await getPool().query(
    "update jobs set ended_at = now() - interval '2 hours' where key = 'b'",
  );

  const replayed = Promise.withResolvers<number>();

  await besideTransaction(
    (client) => client.query("select 1 from jobs where key = 'b' for update"),
    async (client) => {
      replayed.resolve(store.replay({ task: "new", ids: null }));
      await waitForLocks(1);
      await client.query(
        "set local lock_timeout = '1s'; select 1 from jobs where key = 'a' for update",
      );
    },
  );

  expect(await replayed.promise).toBe(2);
});

test("orders of the same keys in another order do not wait for each other", async () => {
  const store = pg({ pool: getPool() });
  const keys = Array.from({ length: 200 }, (_, index) => `k${index}`);

  const order = (list: string[]) =>
    store.add(
      list.map((key) => createOrder({ key })),
      null,
    );

  for (let round = 0; round < 10; round += 1) {
    await getPool().query("truncate jobs");
    await order(keys.slice(0, 100));
    await getPool().query(`update jobs set ${over}`);

    const answers = await Promise.all([
      order(keys),
      order(keys.toReversed()),
      order(keys),
      order(keys.toReversed()),
    ]);

    expect(answers.flat().filter((isNew) => isNew)).toHaveLength(200);
  }
});

test.each(
  ["repeatable read", "serializable"].flatMap((level) =>
    untils.map((until) => ({ level, until })),
  ),
)(
  "in a transaction with $level, an order that is unique until $until is right or fails",
  async ({ level, until }) => {
    const store = pg({ pool: getPool() });
    const client = await getPool().connect();

    try {
      // The first question says what the transaction sees until its end.
      await client.query(`begin isolation level ${level}`);
      await client.query("select 1 from jobs");
      await store.add([createOrder({ until })], null);

      expect(
        await store.add([createOrder({ key: "b", until })], client),
      ).toEqual([true]);
      await expect(
        store.add([createOrder({ until })], client),
      ).rejects.toMatchObject({ code: "40001" });
      await client.query("rollback");
      expect(await listJobs()).toEqual(["new a WAITING"]);

      await client.query(`begin isolation level ${level}`);
      expect(
        await store.add(
          [createOrder({ until }), createOrder({ key: "b", until })],
          client,
        ),
      ).toEqual([false, true]);
      await client.query("commit");
      expect(await listJobs()).toEqual(["new a WAITING", "new b WAITING"]);
    } finally {
      client.release();
    }
  },
);

test("forget goes on after its first ten thousand", async () => {
  const store = pg({ pool: getPool() });

  await getPool().query(
    "insert into jobs (task, input, state, ended_at) select 'new', '{}', 'DONE', now() - interval '2 hours' from generate_series(1, 25000)",
  );

  expect(await store.forget({ before: await store.now() })).toBe(25_000);
});

test("beside a big lane, every small one has its turn", async () => {
  const store = pg({ pool: getPool() });

  const fill = (lane: string, count: number) =>
    getPool().query(
      `insert into jobs (task, lane, input) select 'new', '${lane}', '{}' from generate_series(1, ${count})`,
    );

  await fill("m", 2_000);
  await fill("a", 60);
  await fill("b", 60);
  await fill("x", 60);

  const seen: { [lane: string]: number } = {};

  for (let index = 0; index < 100; index += 1) {
    const { taken } = await store.take({
      task: "new",
      limit: 1,
      lease: HOUR,
      most: 3,
      perLane: null,
    });

    for (const { lane } of taken) {
      seen[lane] = (seen[lane] ?? 0) + 1;
    }
  }

  expect(Math.min(seen.a ?? 0, seen.b ?? 0, seen.x ?? 0)).toBe(20);
});

test("a connection that breaks ends its transaction, and not the process", async () => {
  const store = pg({ pool: getPool() });

  const broken = store.transaction(async (client) => {
    const { rows } = await client.query<{ pid: number }>(
      "select pg_backend_pid() as pid",
    );

    const heard = new Promise((resolve) => {
      client.once("end", resolve);
    });

    // Vitest fails when nobody listens to the error of the client.
    await getPool().query("select pg_terminate_backend($1)", [rows[0]?.pid]);
    await heard;
  });

  await expect(broken).rejects.toThrow("not queryable");
  expect(await store.waiting()).toEqual([]);
});
