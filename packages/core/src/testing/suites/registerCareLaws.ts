import { assertSame } from "src/testing/assertSame";
import { createOrder } from "src/testing/createOrder";
import { takeJobs } from "src/testing/takeJobs";
import { takeOne } from "src/testing/takeOne";
import type { RegisterLaw } from "src/types/internal/RegisterLaw";
import type { RelayStore } from "src/types/RelayStore";
import { LIST_LENGTH } from "src/utils/constants/listLength";

/** Texts that are no id, and one that is an id which no store gives. */
const NOBODYS_IDS = [
  ...["", "nope", "1", "999999999999999999999", "\0"],
  "00000000-0000-8001-8000-000000000000",
  "00000000-0000-8001-8000-00000000000",
];

const stopAll = async <Transaction>(store: RelayStore<Transaction>) => {
  const taken = await takeJobs(store, { limit: 1_000 });

  await Promise.all(
    taken.map((one) =>
      store.end(one, { kind: "STOPPED", reason: `no ${one.key}` }, null),
    ),
  );

  return taken.length;
};

export const registerCareLaws = <Transaction>(
  law: RegisterLaw<Transaction>,
) => {
  law("what failed for good is kept and can be replayed", async (harness) => {
    const { store } = harness;

    await store.add(
      ["a", "b", "c"].map((key) => createOrder({ key })),
      null,
    );
    await stopAll(store);

    const which = { task: "mail", ids: null };
    const stopped = await store.list({ task: "mail", state: "STOPPED" });

    assertSame(
      stopped.map(({ key, reason, attempt }) => [key, reason, attempt]),
      [
        ["a", "no a", 1],
        ["b", "no b", 1],
        ["c", "no c", 1],
      ],
    );

    assertSame(
      await store.replay({ task: "mail", ids: [stopped[1]?.id ?? ""] }),
      1,
    );
    assertSame((await takeOne(store)).key, "b");
    assertSame(await store.replay(which), 2);
    assertSame(await store.replay(which), 0);
    assertSame(
      (await takeJobs(store)).map(({ attempt }) => attempt),
      [1, 1],
    );
  });

  law(
    "only what failed, and only of this kind, is replayed",
    async (harness) => {
      const { store } = harness;

      await store.add([createOrder(), createOrder({ task: "sync" })], null);

      const [taken] = await takeJobs(store, { task: "sync" });

      if (taken === undefined) {
        throw new Error("Expected a job that is due");
      }

      await store.end(taken, { kind: "STOPPED", reason: "no" }, null);

      assertSame(await store.replay({ task: "mail", ids: null }), 0);
      assertSame(await store.replay({ task: "mail", ids: [taken.id] }), 0);
      assertSame(await store.replay({ task: "sync", ids: [taken.id] }), 1);
    },
  );

  law("an id that nobody gave finds nothing", async ({ store }) => {
    await store.add([createOrder()], null);
    await stopAll(store);

    for (const id of NOBODYS_IDS) {
      assertSame(await store.replay({ task: "mail", ids: [id] }), 0);
    }
  });

  law("what was dismissed is over for good", async (harness) => {
    const { store, pass } = harness;
    const orders = ["a", "b", "c"].map((key) => createOrder({ key }));
    const which = { task: "mail", ids: null };

    await store.add(orders, null);
    await stopAll(store);

    const [first] = await store.list({ task: "mail", state: "STOPPED" });

    assertSame(
      await store.dismiss({ task: "mail", ids: [first?.id ?? ""] }),
      1,
    );
    assertSame(
      (await store.list({ task: "mail", state: "STOPPED" })).map(
        ({ key }) => key,
      ),
      ["b", "c"],
    );
    assertSame(await store.dismiss(which), 2);
    assertSame(await store.dismiss(which), 0);

    // Nobody does it, not even when somebody orders it or replays it.
    assertSame(await store.replay(which), 0);
    assertSame(await store.add(orders, null), [false, false, false]);
    assertSame(await store.due(["mail"]), []);

    assertSame(
      (await store.list({ task: "mail", state: "DONE" })).map(
        ({ key, reason, attempt }) => [key, reason, attempt],
      ),
      [
        ["a", "no a", 1],
        ["b", "no b", 1],
        ["c", "no c", 1],
      ],
    );

    await pass("1h");
    assertSame(await store.forget({ before: await store.now() }), 0);
  });

  law(
    "only what failed, and only of this kind, is dismissed",
    async (harness) => {
      const { store } = harness;

      await store.add(
        [createOrder(), createOrder({ task: "sync" }), createOrder()],
        null,
      );

      const [taken] = await takeJobs(store, { task: "sync" });

      if (taken === undefined) {
        throw new Error("Expected a job that is due");
      }

      await takeJobs(store, { limit: 1 });
      assertSame(await store.dismiss({ task: "sync", ids: [taken.id] }), 0);
      await store.end(taken, { kind: "STOPPED", reason: "no" }, null);

      for (const id of NOBODYS_IDS) {
        assertSame(await store.dismiss({ task: "sync", ids: [id] }), 0);
      }

      // One of them waits, and one is running.
      assertSame(await store.dismiss({ task: "mail", ids: null }), 0);
      assertSame(await store.dismiss({ task: "mail", ids: [taken.id] }), 0);
      assertSame(await store.dismiss({ task: "sync", ids: [taken.id] }), 1);
    },
  );

  law(
    "the time of a key counts from its end, and not from its dismissal",
    async ({ store, pass }) => {
      const order = createOrder({ key: "a", until: 3_600_000 });

      await store.add([order], null);
      await stopAll(store);
      await pass("50m");
      assertSame(await store.dismiss({ task: "mail", ids: null }), 1);
      assertSame(await store.add([order], null), [false]);
      await pass("20m");
      assertSame(await store.add([order], null), [true]);
      assertSame(await store.forget({ before: await store.now() }), 1);
    },
  );

  law("several that failed are named at once", async ({ store }) => {
    await store.add(
      ["a", "b", "c", "d"].map((key) => createOrder({ key })),
      null,
    );
    await stopAll(store);

    const stopped = await store.list({ task: "mail", state: "STOPPED" });
    const ids = stopped.map(({ id }) => id);

    const listKeys = async (state: "WAITING" | "DONE") =>
      (await store.list({ task: "mail", state })).map(({ key }) => key);

    assertSame(await store.replay({ task: "mail", ids: [] }), 0);
    assertSame(
      await store.replay({ task: "mail", ids: [...ids.slice(0, 2), "nope"] }),
      2,
    );
    assertSame(await store.dismiss({ task: "mail", ids: ids.slice(1, 3) }), 1);
    assertSame(await listKeys("WAITING"), ["a", "b"]);
    assertSame(await listKeys("DONE"), ["c"]);
  });

  law("a list says when a job was over", async ({ store, pass }) => {
    const which: { task: string; state: "STOPPED" } = {
      task: "mail",
      state: "STOPPED",
    };

    const readEnd = async () => {
      const [stopped] = await store.list(which);

      return stopped?.ended ?? 0;
    };

    await store.add([createOrder()], null);

    const [waiting] = await store.list({ ...which, state: "WAITING" });

    assertSame(waiting?.ended, null);

    const before = await store.now();

    await stopAll(store);

    const end = await readEnd();

    assertSame(end >= before && end <= (await store.now()), true);
    await pass("1h");
    assertSame(await readEnd(), end);

    // It is not over any more.
    await store.replay({ task: "mail", ids: null });

    const [again] = await store.list({ ...which, state: "WAITING" });

    assertSame(again?.ended, null);
  });

  law("a list has an end and an order", async ({ store }) => {
    await store.add(
      Array.from({ length: LIST_LENGTH + 5 }, (_, index) =>
        createOrder({ key: `${index}` }),
      ),
      null,
    );
    await stopAll(store);

    const list = await store.list({ task: "mail", state: "STOPPED" });

    assertSame(
      list.map(({ key }) => key),
      Array.from({ length: LIST_LENGTH }, (_, index) => `${index}`),
    );
  });

  law("forgets what is done and tells no duplicate", async (harness) => {
    const { store, pass } = harness;

    await store.add(
      [
        createOrder({ key: "forever" }),
        createOrder({ key: "started", until: "started" }),
        createOrder({ key: "done", until: "done" }),
        createOrder({ key: "hour", until: 3_600_000 }),
        createOrder(),
        createOrder({ key: "waits", start: { kind: "in", wait: 1e12 } }),
      ],
      null,
    );

    for (const one of await takeJobs(store)) {
      await store.end(one, { kind: "DONE" }, null);
    }

    const end = await store.now();

    assertSame(await store.forget({ before: end - 60_000 }), 0);
    await pass("30m");
    assertSame(await store.forget({ before: end + 60_000 }), 3);
    await pass("1h");
    assertSame(await store.forget({ before: end + 60_000 }), 1);

    assertSame(
      (await store.list({ task: "mail", state: "DONE" })).map(({ key }) => key),
      ["forever"],
    );
    assertSame(await store.waiting(), [{ task: "mail", count: 1 }]);
  });

  law("what failed is not forgotten", async ({ store, pass }) => {
    await store.add([createOrder()], null);
    await stopAll(store);
    await pass("365d");

    assertSame(await store.forget({ before: await store.now() }), 0);
  });
};
