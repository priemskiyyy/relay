import { assertSame } from "src/testing/assertSame";
import { createOrder } from "src/testing/createOrder";
import { takeJobs } from "src/testing/takeJobs";
import { takeOne } from "src/testing/takeOne";
import type { Ending } from "src/types/Ending";
import type { RegisterLaw } from "src/types/internal/RegisterLaw";
import type { Order } from "src/types/Order";
import type { RelayStore } from "src/types/RelayStore";

const HOUR = 3_600_000;

const ENDINGS: Ending[] = [{ kind: "DONE" }, { kind: "STOPPED", reason: "no" }];

const order = async <Transaction>(
  store: RelayStore<Transaction>,
  until: Order["until"],
) => {
  const [isNew] = await store.add([createOrder({ key: "one", until })], null);

  return isNew;
};

export const registerKeyLaws = <Transaction>(law: RegisterLaw<Transaction>) => {
  law("until it starts: then an order is a new job", async ({ store }) => {
    assertSame(await order(store, "started"), true);
    assertSame(await order(store, "started"), false);

    const first = await takeOne(store);

    assertSame(first.key, null);
    assertSame(await order(store, "started"), true);

    // Both wait now: the first one for its next try.
    await store.end(
      first,
      { kind: "WAITING", in: 0, reason: "no", isTryBack: false },
      null,
    );

    assertSame((await takeJobs(store)).length, 2);
  });

  law(
    "until it starts: nobody starts it while a second order is open",
    async ({ store }) => {
      await order(store, "started");

      await store.transaction(async (tx) => {
        const second = createOrder({ key: "one", until: "started" });

        assertSame(await store.add([second], tx), [false]);
        assertSame(await takeJobs(store), []);
      });

      await takeOne(store);
    },
    { beside: true },
  );

  law(
    "until it is done: then an order is a new job, also when it failed for good",
    async ({ store }) => {
      for (const ending of ENDINGS) {
        assertSame(await order(store, "done"), true);

        const taken = await takeOne(store);

        assertSame(await order(store, "done"), false);
        await store.end(taken, ending, null);
      }

      assertSame(await order(store, "done"), true);
    },
  );

  law(
    "until it is done: also when its last worker was lost",
    async (harness) => {
      const { store, pass } = harness;

      assertSame(await order(store, "done"), true);
      await takeOne(store, { most: 1 });
      await pass("2m");
      assertSame(await order(store, "done"), false);
      assertSame(await takeJobs(store, { most: 1 }), []);
      assertSame(await order(store, "done"), true);
    },
  );

  law("for good: also when it is done", async ({ store, pass }) => {
    assertSame(await order(store, "forever"), true);
    await store.end(await takeOne(store), { kind: "DONE" }, null);
    await pass("365d");
    assertSame(await order(store, "forever"), false);
  });

  law("for a time: it begins with the end", async ({ store, pass }) => {
    for (const ending of ENDINGS) {
      assertSame(await order(store, HOUR), true);
      await pass("2h");
      assertSame(await order(store, HOUR), false);

      const taken = await takeOne(store);

      await store.end(taken, ending, null);
      await pass("50m");
      assertSame(await order(store, HOUR), false);
      await pass("20m");
    }

    assertSame(await order(store, HOUR), true);
  });

  law("for a time: a job that was replayed is not over", async (harness) => {
    const { store, pass } = harness;

    await order(store, HOUR);
    await store.end(
      await takeOne(store),
      { kind: "STOPPED", reason: "no" },
      null,
    );
    assertSame(await store.replay({ task: "mail", ids: null }), 1);
    await pass("2h");

    assertSame(await order(store, HOUR), false);
    assertSame((await takeJobs(store)).length, 1);
  });

  law(
    "for a time: an old job stays when its key goes on to a new one",
    async ({ store, pass }) => {
      await order(store, HOUR);
      await store.end(
        await takeOne(store),
        { kind: "STOPPED", reason: "no" },
        null,
      );
      await pass("2h");
      assertSame(await order(store, HOUR), true);

      assertSame(await store.replay({ task: "mail", ids: null }), 1);
      assertSame((await takeJobs(store)).length, 2);
    },
  );

  law(
    "for a time: a key that is free again keeps its place in the call",
    async ({ store, pass }) => {
      await order(store, HOUR);
      await store.end(await takeOne(store), { kind: "DONE" }, null);
      await pass("2h");

      const keys = ["one", null, "two", null];

      const orders = keys.map((key, place) =>
        createOrder({ key, until: HOUR, input: { place } }),
      );

      assertSame(await store.add(orders, null), [true, true, true, true]);

      const taken = await takeJobs(store);
      const places = taken.map(({ input }) => input);

      assertSame(places, [
        { place: 0 },
        { place: 1 },
        { place: 2 },
        { place: 3 },
      ]);
    },
  );
};
