import { Pool } from "pg";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { pg } from "src/utils/pg";
import { afterAll, beforeAll, expect, test } from "vitest";

const opened: Pool[] = [];
const LANES = 20_000;

const getPool = () => {
  const [pool] = opened;

  if (pool === undefined) {
    throw new Error("The pool is not open");
  }

  return pool;
};

beforeAll(async () => {
  // One connection, so that it tells its own numbers before it is asked for them.
  opened.push(
    new Pool({ connectionString: await createDatabase("lanes"), max: 1 }),
  );
  await getPool().query("alter table jobs set (autovacuum_enabled = false)");
});

afterAll(() => Promise.all(opened.map((pool) => pool.end())));

const fill = (task: string, lane: string) =>
  getPool().query(
    `insert into jobs (task, lane, input) select $1, ${lane}, '{}' from generate_series(1, ${LANES})`,
    [task],
  );

/** How many entries of the indexes were read since the table was made. */
const countReads = async () => {
  await getPool().query("select pg_stat_force_next_flush()");

  const { rows } = await getPool().query<{ count: number }>(
    "select sum(idx_tup_read)::float8 as count from pg_stat_user_indexes where relname = 'jobs'",
  );

  return rows[0]?.count ?? 0;
};

test.for([
  { table: "that was never counted", known: [] },
  { table: "that knows only another kind", known: ["known"] },
])(
  "a new kind of job with many lanes is taken at once, in a table $table",
  async ({ known }) => {
    await getPool().query("truncate jobs");

    for (const task of known) {
      await fill(task, "''");
      await getPool().query("analyze jobs");
    }

    await fill("new", "'lane ' || generate_series");

    const store = pg({ pool: getPool() });
    const before = await countReads();

    const { taken } = await store.take({
      ...{ task: "new", limit: 10, lease: 60_000, most: 5, perLane: 1 },
    });

    const reads = (await countReads()) - before;

    expect(new Set(taken.map(({ lane }) => lane)).size).toBe(10);
    // With the wrong index it reads every waiting job again for each lane.
    expect(reads).toBeGreaterThan(0);
    expect(reads).toBeLessThan(LANES);
  },
);
