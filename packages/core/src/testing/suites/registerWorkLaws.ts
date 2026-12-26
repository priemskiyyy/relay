import { assertSame } from "src/testing/assertSame";
import { createOrder } from "src/testing/createOrder";
import { rollBack } from "src/testing/rollBack";
import { takeJobs } from "src/testing/takeJobs";
import { takeOne } from "src/testing/takeOne";
import type { RegisterLaw } from "src/types/internal/RegisterLaw";
import type { Start } from "src/types/Start";
import type { Taken } from "src/types/Taken";

const createMany = (count: number, lane: string) =>
  Array.from({ length: count }, () => createOrder({ lane }));

const listLanes = (jobs: { lane: string }[]) =>
  jobs.map(({ lane }) => lane).toSorted();

export const registerWorkLaws = <Transaction>(
  law: RegisterLaw<Transaction>,
) => {
  law("asked ten times at once, each job is given once", async ({ store }) => {
    await store.add(createMany(30, ""), null);

    const taken = await Promise.all(
      Array.from({ length: 10 }, () => takeJobs(store, { limit: 7 })),
    );

    const rest = await Promise.all([takeJobs(store, { limit: 30 })]);
    const ids = [...taken, ...rest].flat().map(({ id }) => id);

    assertSame([ids.length, new Set(ids).size], [30, 30]);
  });

  law("a worker gets no more than it asked for", async ({ store }) => {
    await store.add([...createMany(5, "a"), ...createMany(5, "b")], null);

    assertSame((await takeJobs(store, { limit: 3 })).length, 3);
    assertSame(await takeJobs(store, { task: "sync" }), []);
  });

  law("many jobs of one lane do not stop the others", async ({ store }) => {
    await store.add(
      [
        ...createMany(600, "big"),
        ...createMany(1, "small"),
        ...createMany(1, ""),
      ],
      null,
    );

    const lanes = listLanes(await takeJobs(store, { limit: 6 }));

    assertSame([...new Set(lanes)], ["", "big", "small"]);
  });

  law("lanes take turns, one job at a time", async ({ store }) => {
    await store.add(
      ["a", "b", "c", "d"].flatMap((lane) => createMany(3, lane)),
      null,
    );

    const seen: Taken[] = [];

    for (let round = 0; round < 4; round += 1) {
      seen.push(await takeOne(store, { limit: 1 }));
    }

    assertSame(listLanes(seen), ["a", "b", "c", "d"]);
  });

  law("each lane gets one before any gets two", async ({ store }) => {
    await store.add(
      ["a", "b", "c"].flatMap((lane) => createMany(3, lane)),
      null,
    );

    const lanes = listLanes(await takeJobs(store, { limit: 4 }));

    assertSame([lanes.length, new Set(lanes).size], [4, 3]);
  });

  law("a lane that is full stops nobody", async ({ store }) => {
    await store.add([...createMany(2, "a"), ...createMany(2, "b")], null);

    const alone = { limit: 1, perLane: 1 };
    const first = await takeOne(store, alone);
    const second = await takeOne(store, alone);

    assertSame(listLanes([first, second]), ["a", "b"]);
    await store.end(second, { kind: "DONE" }, null);
    assertSame((await takeOne(store, alone)).lane, second.lane);
  });

  law("a lane that waits for later stops nobody", async ({ store }) => {
    const start: Start = { kind: "in", wait: 60_000 };

    await store.add(
      [
        ...["a", "b", "c", "z"].map((lane) => createOrder({ lane, start })),
        createOrder({ lane: "m" }),
      ],
      null,
    );

    assertSame((await takeOne(store)).lane, "m");
  });

  law("a limited lane is limited, whoever asks", async ({ store }) => {
    await store.add([...createMany(9, "a"), ...createMany(9, "b")], null);

    const first = await Promise.all(
      Array.from({ length: 6 }, () => takeJobs(store, { perLane: 2 })),
    );

    const next = await takeJobs(store, { perLane: 2 });
    const taken = [...first.flat(), ...next];

    assertSame(listLanes(taken), ["a", "a", "b", "b"]);

    const [one] = taken;

    if (one !== undefined) {
      await store.end(one, { kind: "DONE" }, null);
    }

    assertSame((await takeOne(store, { perLane: 2 })).lane, one?.lane);
  });

  law(
    "a limited lane is limited, also when all ask at once",
    async ({ store }) => {
      for (const lane of Array.from({ length: 12 }, (_, round) => `${round}`)) {
        await store.add(createMany(20, lane), null);

        const taken = await Promise.all(
          Array.from({ length: 8 }, () => takeJobs(store, { perLane: 1 })),
        );

        assertSame(listLanes(taken.flat()), [lane]);
      }
    },
  );

  law("a lease that ran out is a lost try", async ({ store, pass }) => {
    await store.add([createOrder()], null);

    const first = await takeOne(store, { most: 2 });

    await pass("50s");
    assertSame(await store.due(["mail"]), []);
    assertSame(await takeJobs(store), []);
    await pass("20s");
    assertSame(await store.due(["mail"]), ["mail"]);

    const second = await takeOne(store, { most: 2 });

    assertSame(
      [first, second].map(({ id, attempt, turn }) => [
        id === first.id,
        attempt,
        turn,
      ]),
      [
        [true, 1, 1],
        [true, 2, 2],
      ],
    );

    await pass("2m");

    const asked = { task: "mail", limit: 10, lease: 60_000, perLane: null };

    // Whoever stops it says so, and nobody says it again.
    assertSame(
      [
        await store.take({ ...asked, most: 2 }),
        await store.take({ ...asked, most: 2 }),
      ],
      [
        { taken: [], stopped: [first.id] },
        { taken: [], stopped: [] },
      ],
    );

    const stopped = await store.list({ task: "mail", state: "STOPPED" });

    assertSame(
      stopped.map(({ attempt, reason }) => [attempt, reason]),
      [[2, "WORKER_LOST"]],
    );
  });

  law("only the last turn can end a job", async ({ store, pass }) => {
    await store.add([createOrder()], null);

    const late = await takeOne(store, { most: 1 });

    await pass("2m");
    await takeJobs(store, { most: 1 });
    await store.replay({ task: "mail", ids: null });

    const now = await takeOne(store);

    assertSame([late.attempt, now.attempt], [1, 1]);
    assertSame(await store.end(late, { kind: "DONE" }, null), false);
    assertSame(await store.end(now, { kind: "DONE" }, null), true);
    assertSame(await store.end(now, { kind: "DONE" }, null), false);
  });

  law("rows and end are saved together, or not at all", async (harness) => {
    const { store, write, written } = harness;

    await store.add([createOrder()], null);

    const taken = await takeOne(store);

    await rollBack(store, async (tx) => {
      assertSame(await store.end(taken, { kind: "DONE" }, tx), true);
      await write(tx, "lost");
    });

    assertSame(await written(), []);

    await store.transaction(async (tx) => {
      assertSame(await store.end(taken, { kind: "DONE" }, tx), true);
      await write(tx, "kept");
    });

    assertSame(await written(), ["kept"]);
    assertSame(await store.end(taken, { kind: "DONE" }, null), false);
  });

  law(
    "a transaction that was given up saves nothing any more",
    async ({ store, write, written }) => {
      const over: Transaction[] = [];

      await rollBack(store, async (tx) => {
        over.push(tx);
      });

      // Work that took too long goes on, and does not know that nobody waits for it.
      await Promise.allSettled(over.map(async (tx) => write(tx, "late")));
      assertSame(await written(), []);
    },
  );

  law(
    "a transaction that says that it is over has saved its rows",
    async ({ store, write, written }) => {
      const broken = { id: "x", turn: 1, task: "mail", key: null, lane: "" };

      // A question that a database refuses, and an app that catches the error.
      const said = await store
        .transaction(async (tx) => {
          await write(tx, "kept");
          await Promise.allSettled([
            store.end(
              { ...broken, input: {}, attempt: 1 },
              { kind: "DONE" },
              tx,
            ),
          ]);
        })
        .then(
          () => ["kept"],
          () => [],
        );

      assertSame(await written(), said);
    },
  );

  law("a job waits as long as it was told", async ({ store, pass }) => {
    await store.add([createOrder()], null);
    await store.end(
      await takeOne(store),
      { kind: "WAITING", in: 60_000, reason: "mail is down", isTryBack: false },
      null,
    );

    const waiting = await store.list({ task: "mail", state: "WAITING" });

    assertSame(
      waiting.map(({ attempt, reason }) => [attempt, reason]),
      [[1, "mail is down"]],
    );
    await pass("50s");
    assertSame(await takeJobs(store), []);
    await pass("20s");

    const second = await takeOne(store);

    assertSame([second.attempt, second.turn], [2, 2]);
  });

  law("a try that came too early does not count", async ({ store }) => {
    await store.add([createOrder()], null);

    for (const turn of [1, 2, 3]) {
      const taken = await takeOne(store);

      assertSame([taken.attempt, taken.turn], [1, turn]);
      await store.end(
        taken,
        { kind: "WAITING", in: 0, reason: "later", isTryBack: true },
        null,
      );
    }
  });
};
