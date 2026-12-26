import { assertSame } from "src/testing/assertSame";
import { createOrder } from "src/testing/createOrder";
import { rollBack } from "src/testing/rollBack";
import { takeJobs } from "src/testing/takeJobs";
import { takeOne } from "src/testing/takeOne";
import type { Ending } from "src/types/Ending";
import type { RegisterLaw } from "src/types/internal/RegisterLaw";
import type { Order } from "src/types/Order";
import type { RelayStore } from "src/types/RelayStore";

const KEY = { tasks: ["mail"], key: "one" };

const createOne = (until: Order["until"]) => createOrder({ key: "one", until });

/** Long enough for a question to reach the row that it waits for. */
const waitABit = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 30);
  });

/** Asks this while a transaction is open that has done `first`, and gives its answer when that one is rolled back. */
const askBeside = async <Transaction, Answer>(
  store: RelayStore<Transaction>,
  first: (transaction: Transaction) => Promise<unknown>,
  ask: () => Promise<Answer>,
) => {
  const asked: Promise<Answer>[] = [];

  await rollBack(store, async (tx) => {
    await first(tx);
    asked.push(ask());
    await waitABit();
  });

  const [answer] = await Promise.all(asked);

  return answer;
};

/** What happens while a transaction is open that is about the same job. */
export const registerBesideLaws = <Transaction>(
  register: RegisterLaw<Transaction>,
) => {
  const law: RegisterLaw<Transaction> = (name, check) => {
    register(name, check, { beside: true });
  };

  law("an order waits for one that may be taken back", async ({ store }) => {
    const answer = await askBeside(
      store,
      (tx) => store.add([createOne("forever")], tx),
      () => store.transaction((tx) => store.add([createOne("forever")], tx)),
    );

    assertSame(answer, [true]);
    assertSame((await takeJobs(store)).length, 1);
  });

  law("an order waits for an end that may be taken back", async (harness) => {
    const { store } = harness;

    await store.add([createOne("done")], null);

    const taken = await takeOne(store);

    const answer = await askBeside(
      store,
      (tx) => store.end(taken, { kind: "DONE" }, tx),
      () => store.add([createOne("done")], null),
    );

    assertSame(answer, [false]);
    assertSame(await store.waiting(), []);
  });

  law("the end of a try waits for the one that is saved", async (harness) => {
    const { store } = harness;
    const failed: Ending = { kind: "STOPPED", reason: "too long" };

    await store.add([createOrder(), createOrder()], null);

    const [first, second] = await takeJobs(store);

    if (first === undefined || second === undefined) {
      throw new Error("Expected two jobs");
    }

    const isSaved = await askBeside(
      store,
      (tx) => store.end(first, { kind: "DONE" }, tx),
      () => store.end(first, failed, null),
    );

    assertSame(isSaved, true);

    const late: Promise<boolean>[] = [];

    await store.transaction(async (tx) => {
      await store.end(second, { kind: "DONE" }, tx);
      late.push(store.end(second, failed, null));
      await waitABit();
    });

    assertSame(await Promise.all(late), [false]);
  });

  law("nobody cancels an order that is not there yet", async ({ store }) => {
    await store.transaction(async (tx) => {
      await store.add([createOne("forever")], tx);
      assertSame(await store.cancel(KEY, null), false);
    });

    assertSame(await store.cancel(KEY, null), true);
  });

  law("what is canceled is there until it is saved", async ({ store }) => {
    await store.add([createOne("forever")], null);

    await rollBack(store, async (tx) => {
      assertSame(await store.cancel(KEY, tx), true);
      assertSame(await store.waiting(), [{ task: "mail", count: 1 }]);
      assertSame(await takeJobs(store), []);
    });

    // A client may take a transaction back by closing its connection, and the database needs a moment to see that. An order waits for it, and a worker would only come back later.
    assertSame(await store.add([createOne("forever")], null), [false]);
    assertSame((await takeJobs(store)).length, 1);
  });

  law("a job is held until the last order of it is saved", async (harness) => {
    const { store } = harness;

    await store.add([createOne("started")], null);

    const held: Promise<void>[] = [];

    await store.transaction(async (tx) => {
      await store.add([createOne("started")], tx);

      held.push(
        store.transaction(async (other) => {
          await store.add([createOne("started")], other);
          assertSame(await takeJobs(store), []);
        }),
      );
      await waitABit();
      assertSame(await takeJobs(store), []);
    });

    await Promise.all(held);
    assertSame((await takeJobs(store)).length, 1);
  });

  law("of two that wait for each other, one goes on", async ({ store }) => {
    const both = Promise.withResolvers<null>();
    const waiting = new Set<string>();

    const orderBoth = (first: string, second: string) =>
      store.transaction(async (tx) => {
        await store.add([createOrder({ key: first })], tx);
        waiting.add(first);

        if (waiting.size === 2) {
          both.resolve(null);
        }

        await both.promise;
        await store.add([createOrder({ key: second })], tx);
      });

    const ends = await Promise.allSettled([
      orderBoth("one", "two"),
      orderBoth("two", "one"),
    ]);

    assertSame(ends.map(({ status }) => status).toSorted(), [
      "fulfilled",
      "rejected",
    ]);
    assertSame((await takeJobs(store)).length, 2);
  });
};
