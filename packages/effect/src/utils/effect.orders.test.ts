import { Effect } from "effect";
import { openShop } from "src/utils/shop.fixture";
import { expect, test } from "vitest";

const idle = async () => {};

test("an order joins the transaction of the fiber", async () => {
  const { store, jobs, save, rows, inTransaction } = openShop();

  await inTransaction(
    Effect.gen(function* () {
      yield* save("order 1");
      yield* jobs.billing.sendInvoice({ order: "1" });
    }),
  );

  expect([rows, await store.due(["billing.sendInvoice"])]).toEqual([
    ["order 1"],
    ["billing.sendInvoice"],
  ]);
});

test("rolled back, neither the row nor the order ever existed", async () => {
  const { store, jobs, save, rows, inTransaction } = openShop();

  const lost = inTransaction(
    Effect.gen(function* () {
      yield* save("order 1");
      yield* jobs.billing.sendInvoice({ order: "1" });
      yield* jobs.resize.many([{ photo: 1 }, { photo: 2 }]);

      return yield* Effect.fail(new Error("no money"));
    }),
  );

  await expect(lost).rejects.toThrow("no money");
  expect([rows, await store.due(["billing.sendInvoice", "resize"])]).toEqual([
    [],
    [],
  ]);
});

test("an order in no transaction stays when the one around it is undone", async () => {
  const { store, jobs, inTransaction } = openShop();

  await Effect.runPromise(jobs.resize({ photo: 1 }, { tx: "none" }));

  const lost = inTransaction(
    Effect.andThen(jobs.resize({ photo: 2 }), Effect.fail(new Error("undo"))),
  );

  await expect(lost).rejects.toThrow("undo");
  expect(await store.waiting()).toMatchObject([{ count: 1 }]);
});

test("nothing is ordered before the effect runs, and each run orders again", async () => {
  const { store, jobs } = openShop();
  const order = jobs.resize({ photo: 1 }, { tx: "none" });

  expect(await store.waiting()).toEqual([]);

  await Effect.runPromise(order);
  await Effect.runPromise(order);

  expect(await store.waiting()).toMatchObject([{ count: 2 }]);
});

test("what a generator gives is ordered each time that the effect runs", async () => {
  const { store, jobs } = openShop();

  const photos = function* () {
    yield { photo: 1 };
    yield { photo: 2 };
  };

  const order = jobs.resize.many(photos(), { tx: "none" });

  await Effect.runPromise(order);
  await Effect.runPromise(order);

  expect(await store.waiting()).toMatchObject([{ count: 4 }]);
});

test("in and at say when, with a transaction and without", async () => {
  const { store, jobs, inTransaction } = openShop();
  const names = ["billing.sendInvoice", "resize"];
  const at = new Date((await store.now()) + 7_200_000);

  await inTransaction(jobs.billing.sendInvoice({ order: "1" }, { in: "1h" }));
  await Effect.runPromise(jobs.resize({ photo: 1 }, { tx: "none", at }));

  expect(await store.due(names)).toEqual([]);
  store.advance("1h");
  expect(await store.due(names)).toEqual(["billing.sendInvoice"]);
  store.advance("1h");
  expect(await store.due(names)).toEqual(names);
});

test("many are taken in their order, and a key that is taken is a duplicate", async () => {
  const { jobs, relay, inTransaction } = openShop();
  const seen: string[] = [];

  const ordered = await inTransaction(
    jobs.billing.sendInvoice.many([
      { order: "2" },
      { order: "1" },
      { order: "2" },
    ]),
  );

  const worker = relay.worker({
    billing: {
      sendInvoice: async ({ order }) => {
        seen.push(order);
      },
      remind: idle,
    },
    resize: idle,
  });

  await worker.drain();
  expect(ordered.map(({ status }) => status)).toEqual([
    "queued",
    "queued",
    "duplicate",
  ]);
  expect(seen).toEqual(["2", "1"]);
});

test("cancel joins the transaction too", async () => {
  const { store, jobs, inTransaction } = openShop();
  const order = { order: "1" };

  await inTransaction(jobs.billing.sendInvoice(order));

  const lost = inTransaction(
    Effect.andThen(
      jobs.billing.sendInvoice.cancel(order),
      Effect.fail(new Error("undo")),
    ),
  );

  await expect(lost).rejects.toThrow("undo");
  expect(await store.waiting()).toMatchObject([{ count: 1 }]);

  await Effect.runPromise(
    jobs.billing.sendInvoice.cancel(order, { tx: "none" }),
  );
  expect(await store.waiting()).toEqual([]);
});

test("a schedule runs now when somebody says so", async () => {
  const { store, jobs } = openShop();

  await Effect.runPromise(jobs.billing.remind.now());

  expect(await store.due(["billing.remind"])).toEqual(["billing.remind"]);
});

test("an input that does not fit is a defect, and nothing is ordered", async () => {
  const { store, jobs } = openShop();
  const order = jobs.resize({ photo: "of a cat" }, { tx: "none" });

  await expect(Effect.runPromise(order)).rejects.toMatchObject({
    code: "INVALID_INPUT",
  });
  expect(await store.waiting()).toEqual([]);
});
