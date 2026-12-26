import { assertSame } from "src/testing/assertSame";
import { createOrder } from "src/testing/createOrder";
import { rollBack } from "src/testing/rollBack";
import { takeJobs } from "src/testing/takeJobs";
import { takeOne } from "src/testing/takeOne";
import type { RegisterLaw } from "src/types/internal/RegisterLaw";

export const registerOrderLaws = <Transaction>(
  law: RegisterLaw<Transaction>,
) => {
  law("an order is part of its transaction", async ({ store }) => {
    await rollBack(store, async (tx) => {
      await store.add([createOrder({ key: "lost" })], tx);
    });

    await store.transaction((tx) =>
      store.add([createOrder({ key: "kept" })], tx),
    );

    const taken = await takeJobs(store);

    assertSame(
      taken.map(({ key }) => key),
      ["kept"],
    );
  });

  law(
    "nobody sees an order before its transaction is over",
    async ({ store }) => {
      await store.transaction(async (tx) => {
        await store.add([createOrder()], tx);

        assertSame(await store.due(["mail"]), []);
        assertSame(await takeJobs(store), []);
        assertSame(await store.waiting(), []);
      });

      assertSame(await store.due(["mail"]), ["mail"]);
    },
    { beside: true },
  );

  law("what was rolled back is no duplicate", async ({ store }) => {
    const orders = [createOrder({ key: "one" })];

    await rollBack(store, async (tx) => {
      await store.add(orders, tx);
    });

    assertSame(await store.add(orders, null), [true]);
  });

  law("ordered twenty times at once, it is there once", async ({ store }) => {
    const answers = await Promise.all(
      Array.from({ length: 20 }, () =>
        store.add([createOrder({ key: "one" })], null),
      ),
    );

    assertSame(answers.flat().filter((isNew) => isNew).length, 1);
    assertSame((await takeJobs(store)).length, 1);
  });

  law("orders with the same key in one call are one job", async ({ store }) => {
    const orders = ["b", "a", "b", null, null].map((key) =>
      createOrder({ key }),
    );

    assertSame(await store.add(orders, null), [true, true, false, true, true]);

    assertSame(
      await store.add([createOrder({ key: "a", until: "started" })], null),
      [false],
    );
  });

  law("a key belongs to one kind of job", async ({ store }) => {
    const orders = ["mail", "sync"].map((task) =>
      createOrder({ task, key: "one" }),
    );

    assertSame(await store.add(orders, null), [true, true]);
  });

  law("jobs are taken in the order they were given", async ({ store }) => {
    const names = ["d", "a", "c", "b", "e", "f"];

    const toOrders = (some: string[]) =>
      some.map((key) => createOrder({ key, input: { key } }));

    await store.transaction(async (tx) => {
      await store.add(toOrders(names.slice(0, 3)), tx);
      await store.add(toOrders(names.slice(3)), tx);
    });

    const [first, ...rest] = await takeJobs(store, { limit: 1 });
    const others = await takeJobs(store);

    assertSame(rest, []);
    assertSame(first?.key, "d");
    assertSame(others.map(({ key }) => key ?? "").toSorted(), [
      "a",
      "b",
      "c",
      "e",
      "f",
    ]);
  });

  law("jobs without a key keep their order too", async ({ store }) => {
    await store.transaction(async (tx) => {
      await store.add(
        [1, 2, 3].map((number) => createOrder({ input: { number } })),
        tx,
      );
      await store.add(
        [4, 5].map((number) => createOrder({ input: { number } })),
        tx,
      );
    });

    for (const number of [1, 2, 3, 4, 5]) {
      const taken = await takeJobs(store, { limit: 1 });

      assertSame(
        taken.map(({ input }) => input),
        [{ number }],
      );
    }
  });

  law("a job starts at its time and not before", async ({ store, pass }) => {
    const now = await store.now();

    await store.add(
      [
        createOrder({ key: "in", start: { kind: "in", wait: 60_000 } }),
        createOrder({ key: "at", start: { kind: "at", time: now + 180_000 } }),
        createOrder({ key: "past", start: { kind: "at", time: 0 } }),
      ],
      null,
    );

    const takeKeys = async () =>
      (await takeJobs(store, { lease: 3_600_000 })).map(({ key }) => key);

    assertSame(await takeKeys(), ["past"]);
    await pass("50s");
    assertSame(await store.due(["mail"]), []);
    assertSame(await takeKeys(), []);
    await pass("20s");
    assertSame(await store.due(["mail"]), ["mail"]);
    assertSame(await takeKeys(), ["in"]);
    await pass("2m");
    assertSame(await takeKeys(), ["at"]);
  });

  law("an input comes back as it was given", async ({ store }) => {
    const input = {
      z: 1,
      a: { "1": "Zoë \u{1f642} \\u0000 \"'$1", nothing: null },
      numbers: [0, -1.5, 1e21, 0.1],
      empty: ["", [], {}],
    };

    await store.add([createOrder({ input })], null);
    assertSame(
      (await takeJobs(store)).map((taken) => taken.input),
      [input],
    );

    for (const value of ["text", 1, null, false, []]) {
      await store.add([createOrder({ input: value })], null);

      const taken = await takeJobs(store);

      assertSame(
        taken.map((one) => one.input),
        [value],
      );
    }
  });

  law("cancel takes away what waits, in its transaction", async ({ store }) => {
    const which = { tasks: ["mail"], key: "one" };

    await store.add([createOrder({ key: "one" })], null);
    await rollBack(store, async (tx) => {
      assertSame(await store.cancel(which, tx), true);
    });

    assertSame(await store.cancel(which, null), true);
    assertSame(await store.cancel(which, null), false);
    assertSame(await takeJobs(store), []);

    assertSame(await store.add([createOrder({ key: "one" })], null), [true]);
    await takeJobs(store);
    assertSame(await store.cancel(which, null), false);
  });

  law("a job between two tries is not canceled any more", async (harness) => {
    const { store } = harness;

    await store.add([createOrder({ key: "one" })], null);
    await store.end(
      await takeOne(store),
      { kind: "WAITING", in: 60_000, reason: "no", isTryBack: true },
      null,
    );

    assertSame(
      await store.cancel({ tasks: ["mail"], key: "one" }, null),
      false,
    );
  });
};
