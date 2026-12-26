import type { Order, RelayStore } from "@priemskiyyy/relay";
import type { PoolClient } from "pg";
import { Pool } from "pg";
import { createCountingDriver } from "src/testing/createCountingDriver.fixture";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { postgres } from "src/utils/postgres";
import { schema } from "src/utils/schema";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const JOBS = 5_000;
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
    new Pool({ connectionString: await createDatabase("work"), max: 3 }),
  );
});

afterAll(() => Promise.all(opened.map((pool) => pool.end())));

const numbers = `generate_series(1, ${JOBS}) as number`;

const FILLS = {
  waiting: `insert into jobs (task, key, input) select 'a', number, '{}' from ${numbers}`,
  "waiting in 200 lanes": `insert into jobs (task, lane, input) select 'a', number % 200, '{}' from ${numbers}`,
  running: `insert into jobs (task, input, state, attempt, turn, leased_until) select 'a', '{}', 'RUNNING', 1, 1, now() + interval '1 hour' from ${numbers}`,
  lost: `insert into jobs (task, input, state, attempt, turn, leased_until) select 'a', '{}', 'RUNNING', 1, 1, now() - interval '1 hour' from ${numbers}`,
  failed: `insert into jobs (task, input, state, attempt, turn, reason, ended_at) select 'a', '{}', 'STOPPED', 1, 1, 'away', now() from ${numbers}`,
  done: `insert into jobs (task, input, state, attempt, turn, ended_at) select 'a', '{}', 'DONE', 1, 1, now() - interval '1 hour' from ${numbers}`,
  "done, with keys that are over": `insert into jobs (task, key, until, input, state, attempt, turn, ended_at) select 'a', number, '1000', '{}', 'DONE', 1, 1, now() - interval '1 hour' from ${numbers}`,
};

const STATISTICS = {
  // As when an app orders many jobs at once, and PostgreSQL counts them in the middle of it.
  "believes that the table is empty": async (fill: string) => {
    const client = await getPool().connect();

    try {
      await client.query("begin");
      await client.query(fill);
      await getPool().query("analyze jobs");
      await client.query("commit");
    } finally {
      client.release();
    }
  },
  // As after a quiet night, when nothing was waiting and nothing was running.
  "has counted only jobs that are done": async (fill: string) => {
    await getPool().query(
      `insert into jobs (task, key, input, state, attempt, turn, ended_at) select 'old', number, '{}', 'DONE', 1, 1, now() from ${numbers}`,
    );
    await getPool().query("analyze jobs");
    await getPool().query(fill);
  },
  "has counted the jobs": async (fill: string) => {
    await getPool().query(fill);
    await getPool().query("analyze jobs");
  },
};

const createOrders = (count: number) =>
  Array.from({ length: count }, (_, index): Order => ({
    ...{ task: "a", was: [], key: `${index + 1}`, until: "forever" },
    ...{ lane: "", input: {}, start: { kind: "now" } },
  }));

type Case = {
  name: string;
  fill: keyof typeof FILLS;
  ask: (store: RelayStore<PoolClient>) => Promise<unknown>;
  answer: unknown;
  /** So many rows may be looked at, in all steps together. Without `JOBS` in it, it is the same for a table of any size. */
  most: number;
};

const take =
  (perLane: number | null) => async (store: RelayStore<PoolClient>) => {
    const { taken } = await store.take({
      ...{ task: "a", limit: 10, lease: 60_000, most: 5, perLane },
    });

    return taken.length;
  };

const listIds = async (count: number) => {
  const { rows } = await getPool().query<{ id: string }>(
    `select id::text as id from jobs where task = 'a' order by id limit ${count}`,
  );

  return rows.map(({ id }) => id);
};

const endOne =
  (state: "DONE" | "WAITING") => async (store: RelayStore<PoolClient>) => {
    const { rows } = await getPool().query<{ id: string }>(
      "select max(id::text) as id from jobs where task = 'a'",
    );

    const taken = {
      ...{ id: rows[0]?.id ?? "", task: "a", key: null, lane: "" },
      ...{ input: {}, attempt: 1, turn: 1 },
    };

    if (state === "DONE") {
      return store.end(taken, { kind: "DONE" }, null);
    }

    return store.end(
      taken,
      { kind: "WAITING", in: 0, reason: "", isTryBack: false },
      null,
    );
  };

const CASES: Case[] = [
  {
    name: "take 10",
    fill: "waiting",
    ask: take(null),
    answer: 10,
    most: 4_000,
  },
  {
    name: "take 10 of many lanes",
    fill: "waiting in 200 lanes",
    ask: take(1),
    answer: 10,
    most: 4_000,
  },
  {
    name: "take what a dead worker had",
    fill: "lost",
    ask: take(null),
    answer: 10,
    most: 4_000,
  },
  {
    name: "end one job",
    fill: "running",
    ask: endOne("DONE"),
    answer: true,
    most: 10,
  },
  {
    name: "try one job again",
    fill: "running",
    ask: endOne("WAITING"),
    answer: true,
    most: 10,
  },
  {
    name: "order 100 again",
    fill: "waiting",
    ask: (store) => store.add(createOrders(100), null),
    answer: Array.from({ length: 100 }, () => false),
    most: 4_000,
  },
  {
    name: "order 100 whose keys are over",
    fill: "done, with keys that are over",
    ask: (store) => store.add(createOrders(100), null),
    answer: Array.from({ length: 100 }, () => true),
    most: 4_000,
  },
  {
    name: "forget",
    fill: "done",
    ask: async (store) => store.forget({ before: await store.now() }),
    answer: JOBS,
    most: 10 * JOBS,
  },
  {
    name: "rename",
    fill: "waiting",
    ask: (store) => store.rename({ from: "a", to: "b" }),
    answer: JOBS,
    most: 22 * JOBS,
  },
  {
    name: "replay all",
    fill: "failed",
    ask: (store) => store.replay({ task: "a", ids: null }),
    answer: JOBS,
    most: 10 * JOBS,
  },
  {
    name: "dismiss 100",
    fill: "failed",
    ask: async (store) => store.dismiss({ task: "a", ids: await listIds(100) }),
    answer: 100,
    most: 4_000,
  },
  {
    name: "cancel",
    fill: "waiting",
    ask: (store) => store.cancel({ tasks: ["a", "b"], key: "7" }, null),
    answer: true,
    most: 10,
  },
  {
    name: "ask what is due",
    fill: "waiting",
    ask: (store) => store.due(["a", "b"]),
    answer: ["a"],
    most: 10,
  },
  {
    name: "plan the next run",
    fill: "waiting",
    ask: (store) => store.plan({ task: "a", at: Date.now() + 60_000 }),
    answer: undefined,
    most: 2 * JOBS,
  },
];

describe.each(Object.entries(STATISTICS))(
  "PostgreSQL %s",
  (_, fillAndCount) => {
    test.each(CASES)("$name", async ({ fill, ask, answer, most }) => {
      await getPool().query(
        `drop table jobs; ${schema} alter table jobs set (autovacuum_enabled = false)`,
      );
      await fillAndCount(FILLS[fill]);

      const { driver, counted } = createCountingDriver(getPool());

      expect(await ask(postgres({ driver }))).toEqual(answer);
      expect(counted.rows).toBeLessThan(most);
    });
  },
);
