import { Data, Deferred, Effect, Exit, Fiber } from "effect";
import { openShop } from "src/utils/shop.fixture";
import { expect, test } from "vitest";

class NoMoney extends Data.TaggedError("NoMoney") {}

const NAMES = ["billing.sendInvoice"];

/** A row and an order that belong together. */
const openCounter = () => {
  const shop = openShop();

  const place = (order: string) =>
    Effect.gen(function* () {
      yield* shop.save(`order ${order}`);

      return yield* shop.jobs.billing.sendInvoice({ order });
    });

  return { ...shop, place };
};

test("a transaction saves the row and the order, and answers what the effect does", async () => {
  const { store, rows, transaction, place } = openCounter();
  const saved = transaction(place("1"));

  expect(rows).toEqual([]);
  expect(await Effect.runPromise(saved)).toEqual({ status: "queued" });
  expect([rows, await store.due(NAMES)]).toEqual([["order 1"], NAMES]);
});

test("an error undoes both, and keeps its type", async () => {
  const { store, rows, transaction, place } = openCounter();

  const lost = transaction(Effect.andThen(place("1"), new NoMoney())).pipe(
    Effect.catchTag("NoMoney", ({ _tag }) => Effect.succeed(_tag)),
  );

  expect(await Effect.runPromise(lost)).toBe("NoMoney");
  expect([rows, await store.due(NAMES)]).toEqual([[], []]);
});

test("an interrupted transaction is undone before the fiber is over", async () => {
  const { store, rows, transaction, place } = openCounter();

  await Effect.runPromise(
    Effect.gen(function* () {
      const isPlaced = yield* Deferred.make<null>();

      const fiber = yield* Effect.forkChild(
        transaction(
          Effect.gen(function* () {
            yield* place("1");
            yield* Deferred.succeed(isPlaced, null);

            return yield* Effect.never;
          }),
        ),
      );

      yield* Deferred.await(isPlaced);
      expect(rows).toEqual(["order 1"]);

      const exit = yield* Fiber.interrupt(fiber).pipe(
        Effect.andThen(Fiber.await(fiber)),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(rows).toEqual([]);
    }),
  );
  expect(await store.waiting()).toEqual([]);
});

test("one inside of another is a transaction of its own", async () => {
  const { rows, transaction, place } = openCounter();

  const lost = transaction(
    Effect.gen(function* () {
      yield* transaction(place("1"));
      yield* place("2");

      return yield* new NoMoney();
    }),
  );

  expect(Exit.isFailure(await Effect.runPromiseExit(lost))).toBe(true);
  expect(rows).toEqual(["order 1"]);
});

test("what failed is dismissed", async () => {
  const { store, jobs, relay } = openShop();

  const worker = relay.worker({
    billing: { sendInvoice: async () => {}, remind: async () => {} },
    resize: async (_, { fail }) => fail("no such photo"),
  });

  await Effect.runPromise(jobs.resize({ photo: 1 }, { tx: "none" }));
  await worker.drain();

  const dismissed = Effect.gen(function* () {
    const [failed] = yield* jobs.resize.failed();
    const some = yield* jobs.resize.dismiss(failed?.id ?? "");

    return [failed?.reason, some, yield* jobs.resize.dismiss()];
  });

  expect(await Effect.runPromise(dismissed)).toEqual(["no such photo", 1, 0]);
  expect(await store.due(["resize"])).toEqual([]);
});
