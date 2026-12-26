import { assertSame } from "src/testing/assertSame";
import { createOrder } from "src/testing/createOrder";
import { rollBack } from "src/testing/rollBack";
import { takeJobs } from "src/testing/takeJobs";
import { takeOne } from "src/testing/takeOne";
import type { RegisterLaw } from "src/types/internal/RegisterLaw";

const NAMES = { from: "post", to: "mail" };

const createOld = (key: string | null) =>
  createOrder({ task: "post", key, input: { by: "the old name" } });

const createNew = (key: string | null) =>
  createOrder({ was: ["post"], key, input: { by: "the new name" } });

export const registerNameLaws = <Transaction>(
  law: RegisterLaw<Transaction>,
) => {
  law("a job goes on under its new name", async ({ store }) => {
    await store.add([createOld("one"), createOld(null)], null);

    assertSame(await store.rename(NAMES), 2);
    assertSame(await store.rename(NAMES), 0);
    assertSame(await store.waiting(), [{ task: "mail", count: 2 }]);
    assertSame(await store.add([createNew("one")], null), [false]);
    assertSame((await takeJobs(store)).length, 2);
  });

  law("a worker with the old name can still end its job", async (harness) => {
    const { store } = harness;

    await store.add([createOld("one")], null);

    const taken = await takeOne(store, { task: "post" });

    await store.rename(NAMES);
    assertSame(await store.end(taken, { kind: "DONE" }, null), true);
  });

  law(
    "a job that was lost under its old name is found under the new one",
    async ({ store, pass }) => {
      await store.add([createOld("one")], null);
      await takeOne(store, { task: "post" });
      await store.rename(NAMES);
      await pass("2m");

      assertSame((await takeOne(store)).attempt, 2);
    },
  );

  law(
    "a job that was lost under its old name still counts as one that waits",
    async ({ store, pass }) => {
      await store.add([createOld("one")], null);
      await takeOne(store, { task: "post" });
      assertSame(await store.waiting(), []);
      await pass("2m");

      assertSame(await store.waiting(), [{ task: "post", count: 1 }]);
    },
  );

  law(
    "a job gets its new name where the time of its key is over",
    async ({ store, pass }) => {
      const until = 3_600_000;

      await store.add([{ ...createNew("one"), until }], null);
      await store.end(await takeOne(store), { kind: "DONE" }, null);
      await pass("2h");
      await store.add([{ ...createOld("one"), until }], null);

      assertSame(await store.rename(NAMES), 1);
      assertSame((await takeOne(store)).input, { by: "the old name" });
    },
  );

  law(
    "an order is a duplicate of what waits under the old name",
    async ({ store }) => {
      await store.add([createOld("one")], null);

      assertSame(await store.add([createNew("one"), createNew("two")], null), [
        false,
        true,
      ]);
      await store.rename(NAMES);

      assertSame(
        (await takeJobs(store)).map(({ key }) => key ?? "").toSorted(),
        ["one", "two"],
      );
    },
  );

  law("ordered under both names, it is done once", async ({ store }) => {
    await store.add([createNew("one")], null);
    await store.add([createOld("one")], null);
    await store.rename(NAMES);

    assertSame((await takeOne(store)).input, { by: "the new name" });
  });

  law("cancel finds a job under its old name", async ({ store }) => {
    await store.add([createOld("one")], null);

    assertSame(
      await store.cancel({ tasks: ["mail", "post"], key: "one" }, null),
      true,
    );
    assertSame(await store.waiting(), []);
  });

  law("an old name is given up in its transaction", async ({ store }) => {
    await store.add([createOld("one")], null);
    await rollBack(store, async (tx) => {
      await store.add([createNew("one")], tx);
    });

    assertSame(await store.waiting(), [{ task: "post", count: 1 }]);
  });
};
