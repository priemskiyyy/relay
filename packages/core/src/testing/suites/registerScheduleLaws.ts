import { assertSame } from "src/testing/assertSame";
import { createOrder } from "src/testing/createOrder";
import { takeJobs } from "src/testing/takeJobs";
import { takeOne } from "src/testing/takeOne";
import type { RegisterLaw } from "src/types/internal/RegisterLaw";
import type { RelayStore } from "src/types/RelayStore";

const MINUTE = 60_000;

const countWaiting = async <Transaction>(store: RelayStore<Transaction>) =>
  (await store.waiting()).map(({ count }) => count);

export const registerScheduleLaws = <Transaction>(
  law: RegisterLaw<Transaction>,
) => {
  law("one run is planned, whoever plans it", async ({ store, pass }) => {
    const at = (await store.now()) + MINUTE;

    await Promise.all(
      Array.from({ length: 10 }, () => store.plan({ task: "mail", at })),
    );

    assertSame(await countWaiting(store), [1]);
    assertSame(await takeJobs(store), []);
    await pass("2m");
    assertSame((await takeOne(store)).input, { at });
  });

  law("of different plans at once, one stays", async ({ store }) => {
    const now = await store.now();

    await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        store.plan({ task: "mail", at: now + (index + 1) * MINUTE }),
      ),
    );

    assertSame(await countWaiting(store), [1]);
  });

  law("a new plan takes the place of the old one", async ({ store }) => {
    const now = await store.now();

    await store.plan({ task: "mail", at: now + 60 * MINUTE });
    await store.plan({ task: "mail", at: now + 30 * MINUTE });

    assertSame(
      (await store.list({ task: "mail", state: "WAITING" })).map(
        ({ input }) => input,
      ),
      [{ at: now + 30 * MINUTE }],
    );
  });

  law("a run that is due waits for its worker", async ({ store, pass }) => {
    const now = await store.now();

    await store.plan({ task: "mail", at: now + MINUTE });
    await pass("10m");
    await store.plan({ task: "mail", at: now + 60 * MINUTE });

    assertSame((await takeOne(store)).input, { at: now + MINUTE });
  });

  law("a run that waits for its next try stays", async ({ store, pass }) => {
    const now = await store.now();

    await store.plan({ task: "mail", at: now + MINUTE });
    await pass("2m");
    await store.end(
      await takeOne(store),
      { kind: "WAITING", in: 5 * MINUTE, reason: "no", isTryBack: false },
      null,
    );
    await store.plan({ task: "mail", at: now + 60 * MINUTE });
    await pass("6m");

    const again = await takeOne(store);

    assertSame([again.input, again.attempt], [{ at: now + MINUTE }, 2]);
  });

  law("a run that somebody asked for stays", async ({ store }) => {
    const now = await store.now();

    await store.add([createOrder({ input: { at: now } })], null);
    await store.plan({ task: "mail", at: now + MINUTE });

    assertSame((await takeOne(store)).input, { at: now });
  });

  law("a run that is done is not planned again", async ({ store, pass }) => {
    const at = (await store.now()) + MINUTE;

    await store.plan({ task: "mail", at });
    await pass("2m");
    await store.end(await takeOne(store), { kind: "DONE" }, null);
    await store.plan({ task: "mail", at });

    assertSame(await takeJobs(store), []);
  });

  law("runs that are done can be forgotten", async ({ store, pass }) => {
    const at = (await store.now()) + MINUTE;

    await store.plan({ task: "mail", at });
    await pass("2m");
    await store.end(await takeOne(store), { kind: "DONE" }, null);
    await pass("1d");
    assertSame(await store.forget({ before: await store.now() }), 0);
    await pass("2d");
    assertSame(await store.forget({ before: await store.now() }), 1);
  });
};
