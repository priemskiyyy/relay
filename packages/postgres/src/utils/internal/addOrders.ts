import type { Order } from "@priemskiyyy/relay";
import type { Driver } from "src/types/Driver";
import { moveJobs } from "src/utils/internal/moveJobs";
import { NEW_ID } from "src/utils/internal/newId";
import { readColumn } from "src/utils/internal/readColumn";
import { sql } from "src/utils/internal/sql";

/** While a job that is unique until it starts waits, it also stands for a second order. Then its row is locked until this transaction ends, so no worker starts it and reads the rows as they were. */
const HOLD = "do update set until = jobs.until";

/** An order, its place in the call, and the id that it was given when it was written in vain before. */
type Asked = { order: Order; place: number; id: string | null };

type Written = { id: string; isNew: boolean };

// The ids are given in the order of the orders, and the rows are written in the order of their keys. Without the second, two transactions could wait for each other.
const insert = async <Transaction>(
  driver: Driver<Transaction>,
  { asked, onConflict }: { asked: Asked[]; onConflict: string },
  transaction: Transaction | null,
) => {
  if (asked.length === 0) {
    return new Map<number, Written>();
  }

  // Only a new row has the id that its order was given.
  const rows = await driver.query(
    `with given as materialized (
      select
        o->>'id' as id, o->>'task' as task, o->>'key' as key, o->>'until' as until, o->>'lane' as lane, o->'input' as input, place,
        case o->'start'->>'kind'
          when 'now' then now()
          when 'in' then now() + (o->'start'->>'wait')::float8 * interval '1 millisecond'
          when 'at' then to_timestamp((o->'start'->>'time')::float8 / 1000)
        end as run_at
      from json_array_elements($1::text::json) with ordinality as asked(o, place)
    ), numbered as materialized (
      select coalesce(given.id::uuid, ${NEW_ID}) as id, task, key, until, lane, input, run_at, place
      from (select * from given order by place) as given
    ), written as (
      insert into jobs (id, task, key, until, lane, input, run_at)
      select id, task, key, until, lane, input, run_at from numbered order by task, key
      on conflict (task, key) ${onConflict}
      returning id
    )
    select id::text as id, id in (select id from written) as fresh from numbered order by place`,
    [JSON.stringify(asked.map(({ order, id }) => ({ ...order, id })))],
    transaction,
  );

  return new Map<number, Written>(
    rows.flatMap((row, index) => {
      const one = asked[index];

      if (one === undefined) {
        return [];
      }

      const id = readColumn.text(row, "id");

      return [[one.place, { id, isNew: readColumn.yes(row, "fresh") }]];
    }),
  );
};

/**
 * Says which of these keys tell no duplicate, and frees those whose time is over.
 *
 * A key can also be gone: somebody forgot its job after the order had met it.
 */
const freeKeys = async <Transaction>(
  driver: Driver<Transaction>,
  { task, keys }: { task: string; keys: string[] },
  transaction: Transaction | null,
) => {
  if (keys.length === 0) {
    return new Set<string>();
  }

  const rows = await driver.query(
    `with asked as materialized (
      select key, (select id from jobs where task = $1 and jobs.key = given.key limit 1) as id
      from json_array_elements_text($2::text::json) as given(key)
    ), old as (
      select id from jobs
      where id = any(array(select id from asked)) and ${sql.isKeyOver}
      order by key for update
    ), freed as (
      update jobs set key = null where id = any(array(select id from old))
    )
    select key from asked where (
      select true from jobs where jobs.task = $1 and jobs.key = asked.key and (${sql.isKeyOver}) is not true limit 1
    ) is null`,
    [task, JSON.stringify(keys)],
    transaction,
  );

  return new Set(rows.map((row) => readColumn.text(row, "key")));
};

/** Orders of one job that follow each other. A call of Relay is always one such run. */
const toRuns = (orders: Order[]) => {
  const runs: { first: Order; orders: Order[] }[] = [];

  for (const order of orders) {
    const run = runs.at(-1);

    if (run?.first.task === order.task && run.first.until === order.until) {
      run.orders.push(order);
      continue;
    }

    runs.push({ first: order, orders: [order] });
  }

  return runs;
};

/** Writes orders of one job. */
const addRun = async <Transaction>(
  driver: Driver<Transaction>,
  { first: { task, was, until }, orders }: { first: Order; orders: Order[] },
  transaction: Transaction | null,
) => {
  const onConflict = until === "started" ? HOLD : "do nothing";
  const places = new Map<string, number>();

  // The first order with a key counts, and the others are its duplicates.
  const asked = orders.flatMap((order, place): Asked[] => {
    if (order.key === null) {
      return [{ order, place, id: null }];
    }

    if (places.has(order.key)) {
      return [];
    }

    places.set(order.key, place);

    return [{ order, place, id: null }];
  });

  const keys = [...places.keys()];

  // What waits under an old name gets the new one first, and is a duplicate like any other then.
  for (const from of keys.length === 0 ? [] : was) {
    await moveJobs(driver, { from, to: task, keys }, transaction);
  }

  const written = await insert(driver, { asked, onConflict }, transaction);
  const isNew = (place: number) => written.get(place)?.isNew ?? false;

  const freed = await freeKeys(
    driver,
    { task, keys: keys.filter((key) => !isNew(places.get(key) ?? -1)) },
    transaction,
  );

  // With the ids of the first time, so that they do not go behind the orders that came after them.
  const again = asked.flatMap((one) => {
    if (one.order.key === null || !freed.has(one.order.key)) {
      return [];
    }

    return [{ ...one, id: written.get(one.place)?.id ?? null }];
  });

  const rewritten = await insert(
    driver,
    { asked: again, onConflict },
    transaction,
  );

  return orders.map((_, place) => rewritten.get(place)?.isNew ?? isNew(place));
};

/** Writes the orders, and says for each whether it is new. */
export const addOrders = async <Transaction>(
  driver: Driver<Transaction>,
  orders: Order[],
  transaction: Transaction | null,
): Promise<boolean[]> => {
  // More than one question may be needed for these, and half of the orders are none.
  if (
    transaction === null &&
    orders.length > 1 &&
    orders.some(({ key }) => key !== null)
  ) {
    return driver.transaction((own) => addOrders(driver, orders, own));
  }

  const answers: boolean[] = [];

  for (const run of toRuns(orders)) {
    answers.push(...(await addRun(driver, run, transaction)));
  }

  return answers;
};
