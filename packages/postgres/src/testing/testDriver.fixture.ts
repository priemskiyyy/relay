import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { job, Relay } from "@priemskiyyy/relay";
import { testRelayStore } from "@priemskiyyy/relay/testing";
import { attackOwnTransaction } from "src/testing/attackOwnTransaction.fixture";
import { attackRows } from "src/testing/attackRows.fixture";
import { createHarness } from "src/testing/createHarness.fixture";
import type { TestClient } from "src/testing/TestClient.fixture";
import { z } from "zod";

/** Closes the connection of every transaction that waits for its next question. */
const BREAK =
  "select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and state = 'idle in transaction'";

/** What Vitest and Bun have in common. */
type Runner = {
  test: (name: string, run: () => Promise<void>) => unknown;
  beforeAll: (run: () => Promise<void>) => unknown;
  afterAll: (run: () => Promise<void>) => unknown;
};

/** Runs everything that a store has to keep over this client. */
export const testDriver = <Transaction>({
  runner: { test, beforeAll, afterAll },
  connect,
  hasOneConnection = false,
}: {
  runner: Runner;
  connect: () => Promise<TestClient<Transaction>>;
  hasOneConnection?: boolean;
}) => {
  const opened: TestClient<Transaction>[] = [];

  const getClient = () => {
    const [client] = opened;

    if (client === undefined) {
      throw new Error("The client is not open");
    }

    return client;
  };

  beforeAll(async () => {
    opened.push(await connect());
  });

  afterAll(async () => {
    await Promise.all(opened.map(async (client) => client.close()));
  });

  testRelayStore({
    test,
    hasOneConnection,
    create: () => createHarness(getClient()),
  });

  test("SQL in `finish`, attacked in a simulation", async () => {
    assert.ok((await attackRows(getClient())) > 50);
  });

  test("a transaction beside `finish`, attacked in a simulation", async () => {
    assert.ok((await attackOwnTransaction(getClient())) > 5);
  });

  test("a table of the app is asked through the store, in a transaction and beside it", async () => {
    const { open } = getClient();
    const { written } = await createHarness(getClient());
    const store = open();
    const insert = "insert into written (text) values ($1) returning text";

    const lost = store.transaction(async (tx) => {
      await store.query(insert, ["lost"], tx);

      throw new Error("the work failed");
    });

    await assert.rejects(lost, /the work failed/);

    const kept = await store.transaction((tx) =>
      store.query(insert, ["kept"], tx),
    );

    const beside = await store.query(insert, ["beside"], null);

    assert.deepEqual(
      [kept, beside],
      [[{ text: "kept" }], [{ text: "beside" }]],
    );
    assert.deepEqual(await written(), ["kept", "beside"]);
  });

  test("a question that comes after its transaction is refused, however that ended", async () => {
    const { written } = await createHarness(getClient());
    const store = getClient().open();
    const insert = "insert into written (text) values ($1)";
    const ended: Transaction[] = [];

    const failed = store.transaction(async (tx) => {
      ended.push(tx);

      throw new Error("the work failed");
    });

    await assert.rejects(failed, /the work failed/);

    // It comes last, because a failure may close the connection that both of them had.
    await store.transaction(async (tx) => {
      ended.push(tx);
      await store.query(insert, ["saved"], tx);
    });

    for (const tx of ended) {
      await assert.rejects(store.query(insert, ["late"], tx));
    }

    assert.equal(ended.length, 2);
    assert.deepEqual(await written(), ["saved"]);
  });

  test("a question that was made in time and awaited too late is saved with its transaction, or refused", async () => {
    const { write } = getClient();
    const { written } = await createHarness(getClient());
    const store = getClient().open();
    const made: unknown[] = [];
    const saved: string[] = [];

    await store.transaction(async (tx) => {
      made.push(write(tx, "late"));
    });

    // It has the connection of the one before.
    const other = store.transaction(async () => {
      const [late] = await Promise.allSettled(made);

      if (late?.status === "fulfilled") {
        saved.push("late");
      }

      throw new Error("the work of somebody else failed");
    });

    await assert.rejects(other, /somebody else/);
    assert.deepEqual(await written(), saved);
  });

  test("work that gives its transaction back is saved, and says so", async () => {
    const { written } = await createHarness(getClient());
    const store = getClient().open();

    await store.transaction(async (tx) => {
      await store.query("insert into written (text) values ('a')", [], tx);

      return tx;
    });

    assert.deepEqual(await written(), ["a"]);
  });

  test("a `$5` in a quoted text stays when there is no fifth value", async () => {
    assert.deepEqual(
      await getClient()
        .open()
        .query("select 'costs $5' as label, $1::text as value", ["v"], null),
      [{ label: "costs $5", value: "v" }],
    );
  });

  test("a big number that is cast is read as it is with every client", async () => {
    assert.deepEqual(
      await getClient()
        .open()
        .query(
          "select count(*)::int as count, sum(big)::float8 as sum, max(big)::text as max from (values (5000000000::bigint), (1)) as numbers (big)",
          [],
          null,
        ),
      [{ count: 2, sum: 5_000_000_001, max: "5000000000" }],
    );
  });

  test("a job runs again when its work sends a rollback of its own", async () => {
    const { send } = getClient();
    const { store, write, written } = await createHarness(getClient());

    const relay = new Relay({
      store,
      jobs: { pay: job({ input: z.object({}), retry: { times: 0 } }) },
    });

    await relay.jobs.pay({}, { tx: "none" });

    const worker = relay.worker({
      pay: (_, { finish }) =>
        finish(async (tx) => {
          await write(tx, "invoice");
          await send(tx, "rollback");
        }),
    });

    await worker.drain();
    assert.deepEqual(await written(), []);

    const reasons = await relay.jobs.pay.failed();

    assert.equal(reasons.length, 1);
    assert.match(reasons[0]?.reason ?? "", /Nothing was saved/);
  });

  if (hasOneConnection) {
    return;
  }

  test("a connection that breaks in the middle of a transaction saves neither half of it", async () => {
    const { ask } = getClient();
    const { store, write, written } = await createHarness(getClient());

    const saved = store.transaction(async (tx) => {
      await write(tx, "before");
      await ask(BREAK);
      // The client hears of it, and somebody else goes on with the pool.
      await wait(50);
      await ask("select 1");
      await write(tx, "after");
    });

    await assert.rejects(saved);
    assert.deepEqual(await written(), []);
  });
};
