import type { Order } from "@priemskiyyy/relay";
import { Pool } from "pg";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { pg } from "src/utils/pg";
import { schema } from "src/utils/schema";
import { afterAll, beforeEach, expect, test } from "vitest";

const pool = new Pool({ connectionString: await createDatabase("ids") });
const store = pg({ pool });

afterAll(() => pool.end());

beforeEach(async () => {
  await pool.query("truncate jobs");
  // Here the count passes the version of the UUID, which stands in its middle.
  await pool.query("alter sequence jobs_id_seq restart with 4090");
});

const listIds = async () => {
  const { rows } = await pool.query<{ id: string }>(
    "select id::text as id from jobs order by (input->>'n')::int",
  );

  return rows.map(({ id }) => id);
};

const createOrder = (n: number): Order => ({
  task: "mail",
  was: [],
  key: null,
  until: "forever",
  lane: "",
  input: { n },
  start: { kind: "now" },
});

const order = (count: number) =>
  store.add(
    Array.from({ length: count }, (_, n) => createOrder(n)),
    null,
  );

test("an id is a UUID of version 8, and they stand in the order of the orders", async () => {
  await order(12);

  const ids = await listIds();

  expect(ids.toSorted()).toEqual(ids);
  expect([ids[0], ids[5], ids[6]].map((id) => id?.slice(0, 18))).toEqual([
    "00000000-0000-8ffa",
    "00000000-0000-8fff",
    "00000000-0001-8000",
  ]);

  for (const id of ids) {
    expect(id).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-8[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
    );
  }
});

test("a copy of the database goes on with other ids", async () => {
  await order(3);

  const before = await listIds();

  // As after a backup: the rows and the count are those of before.
  await pool.query("truncate jobs");
  await pool.query("alter sequence jobs_id_seq restart with 4090");
  await order(3);

  const after = await listIds();

  expect(after.map((id) => id.slice(0, 18))).toEqual(
    before.map((id) => id.slice(0, 18)),
  );
  expect(new Set([...before, ...after]).size).toBe(6);
});

test("to run the schema again changes no id and does not count again", async () => {
  await order(1);
  await pool.query(schema);
  await order(1);

  expect((await listIds()).map((id) => id.slice(0, 18)).toSorted()).toEqual([
    "00000000-0000-8ffa",
    "00000000-0000-8ffb",
  ]);
});
