import {
  setImmediate as nextTurn,
  setTimeout as wait,
} from "node:timers/promises";
import { memory } from "src/testing/memory";
import { simulate } from "src/testing/simulate";
import type { Calls } from "src/types/Calls";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { RelayStore } from "src/types/RelayStore";
import type { WorkOf } from "src/types/WorkOf";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";

const input = z.object({ id: z.string() });
const none: { tx: "none" } = { tx: "none" };

/** A database with rows, whose transactions are its own and take a while, as real ones do. */
const createDatabase = () => {
  const store = memory();
  const rows: string[] = [];
  const open = new Set<MemoryTransaction>();
  const state = { refusesCommit: false };

  const transaction: RelayStore<MemoryTransaction>["transaction"] = async (
    run,
  ) => {
    await nextTurn();

    return store.transaction(async (tx) => {
      open.add(tx);

      try {
        const answer = await run(tx);

        await nextTurn();

        if (state.refusesCommit) {
          state.refusesCommit = false;

          throw new Error("the commit was refused");
        }

        return answer;
      } finally {
        await nextTurn();
        open.delete(tx);
      }
    });
  };

  return {
    rows,
    open,
    state,
    store: { ...store, transaction },
    save: async (tx: MemoryTransaction, row: string) => {
      if (!open.has(tx)) {
        throw new Error("This transaction is not one of the database.");
      }

      await nextTurn();
      rows.push(row);
      tx.undo.push(() => rows.pop());
    },
  };
};

let database: ReturnType<typeof createDatabase>;

beforeEach(() => {
  database = createDatabase();
});

const jobs = {
  invoice: job({ input, retry: { times: 5, first: "10s" } }),
  mail: job({ input }),
  reminder: job({
    input,
    unique: { by: ({ id }) => id, until: "done" },
  }),
};

type Services = {
  jobs: Calls<typeof jobs, MemoryTransaction>;
  sent: string[];
  send: (id: string) => Promise<void>;
};

const createWorld = (
  calls: Calls<typeof jobs, MemoryTransaction>,
): Services => {
  const sent: string[] = [];

  return {
    jobs: calls,
    sent,
    send: async (id) => {
      if (!sent.includes(id)) {
        sent.push(id);
      }
    },
  };
};

type Work = WorkOf<Relay<typeof jobs, MemoryTransaction>>;

const work = ({ jobs: calls, send }: Services): Work => ({
  invoice: async ({ id }, { finish }) => {
    await finish(async (tx) => {
      await database.save(tx, id);
      await calls.mail({ id }, { tx });
    });
  },
  mail: ({ id }) => send(id),
  reminder: ({ id }) => send(id),
});

const start = (handlers: (services: Services) => Work = work) =>
  simulate(new Relay({ store: database.store, jobs }), {
    world: createWorld,
    work: handlers,
    tx: "real",
  });

test("`finish` begins its transaction in the database of the relay", async () => {
  const app = start();

  await app.jobs.invoice({ id: "o1" }, none);

  expect(await app.run()).toBe(2);
  expect(database.rows).toEqual(["o1"]);
  expect(app.world.sent).toEqual(["o1"]);
  expect(await database.store.waiting()).toEqual([]);
});

test("when the database refuses the commit, neither the job is over nor its order is there", async () => {
  const app = start();

  await app.jobs.invoice({ id: "o1" }, none);
  database.state.refusesCommit = true;

  expect(await app.run()).toBe(1);
  expect(database.rows).toEqual([]);
  expect(app.world.sent).toEqual([]);

  await app.advance("10s");

  expect(database.rows).toEqual(["o1"]);
  expect(app.world.sent).toEqual(["o1"]);
});

test("time passes as in memory", async () => {
  const app = start();

  await app.jobs.mail({ id: "o1" }, { tx: "none", in: "3d" });
  await app.advance("71h");

  expect(app.world.sent).toEqual([]);

  await app.advance("1h");

  expect(app.world.sent).toEqual(["o1"]);
});

test("a transaction that the simulation did not begin is refused, because nobody would hear how it ends", async () => {
  const app = start();

  await expect(
    database.store.transaction((tx) => app.jobs.mail({ id: "o1" }, { tx })),
  ).rejects.toThrow(
    'The simulation did not begin this `tx`, or it is over. In a simulation, order with the `tx` of `finish`, or with "none".',
  );
  expect(await app.run()).toBe(0);
});

test("whatever goes wrong, one row and one mail", async () => {
  const app = start();

  const { stories } = await app.attack({
    act: async ({ jobs: calls }) => {
      database.rows.length = 0;
      await calls.invoice({ id: "o1" }, none);
    },
    check: ({ world }) => {
      expect(database.rows).toEqual(["o1"]);
      expect(world.sent).toEqual(["o1"]);
      expect(database.open.size).toBe(0);
    },
  });

  expect(stories).toBeGreaterThan(50);
});

test("a row that is written beside `finish` is found", async () => {
  const app = start(({ send }) => ({
    invoice: async ({ id }, { finish }) => {
      await database.store.transaction((tx) => database.save(tx, id));
      await finish(async () => {});
    },
    mail: ({ id }) => send(id),
    reminder: async () => {},
  }));

  const attack = app.attack({
    act: async ({ jobs: calls }) => {
      database.rows.length = 0;
      await calls.invoice({ id: "o1" }, none);
    },
    check: () => expect(database.rows).toHaveLength(1),
  });

  await expect(attack).rejects.toThrowErrorMatchingInlineSnapshot(`
    [Error: expected [ 'o1', 'o1' ] to have a length of 1 but got 2

      1. the worker dies before finish is saved
      2. finish
      3. "done" is saved]
  `);
});

test("in an attack one job comes after the other, so that a story is told the same way each time", async () => {
  const working = { now: 0, most: 0 };

  const app = start((services) => ({
    ...work(services),
    mail: async ({ id }) => {
      working.now += 1;
      working.most = Math.max(working.most, working.now);
      await nextTurn();
      await services.send(id);
      working.now -= 1;
    },
  }));

  await app.attack({
    troubles: 0,
    act: ({ jobs: calls }) =>
      calls.mail.many([{ id: "o1" }, { id: "o2" }, { id: "o3" }], none),
    check: ({ world }) => expect(world.sent).toEqual(["o1", "o2", "o3"]),
  });

  expect(working.most).toBe(1);
});

test("a worker that dies inside of `finish` leaves no transaction behind", async () => {
  const found: number[] = [];

  const app = start(({ send }) => ({
    invoice: async ({ id }, { finish }) => {
      found.push(database.open.size);
      await finish(async (tx) => {
        await database.save(tx, id);
        await send(id);
      });
    },
    mail: async () => {},
    reminder: async () => {},
  }));

  await app.attack({
    act: async ({ jobs: calls }) => {
      database.rows.length = 0;
      await calls.invoice({ id: "o1" }, none);
    },
    check: ({ world }) => {
      expect(database.rows).toEqual(["o1"]);
      expect(world.sent).toEqual(["o1"]);
    },
  });

  expect(Math.max(...found)).toBe(0);
});

test("what is canceled in a transaction that fails is still ordered", async () => {
  const app = start(({ jobs: calls, send }) => ({
    invoice: async ({ id }, { finish }) => {
      await finish(async (tx) => {
        await calls.reminder.cancel({ id }, { tx });

        throw new Error("the database is away");
      });
    },
    mail: async () => {},
    reminder: ({ id }) => send(id),
  }));

  await app.jobs.reminder({ id: "o1" }, { tx: "none", in: "1d" });
  await app.jobs.invoice({ id: "o1" }, none);
  await app.advance("1d");

  expect(app.world.sent).toEqual(["o1"]);
});

test("what goes on after its transaction can order nothing in it", async () => {
  const late: Promise<unknown>[] = [];

  const app = start(({ jobs: calls }) => ({
    invoice: async ({ id }, { finish }) => {
      await finish(async (tx) => {
        const order = async () => {
          await nextTurn();
          await nextTurn();
          await nextTurn();
          await calls.mail({ id }, { tx });
        };

        late.push(order().catch((error: unknown) => error));
      });
    },
    mail: async () => {},
    reminder: async () => {},
  }));

  await app.jobs.invoice({ id: "o1" }, none);
  await app.run();

  expect(await Promise.all(late)).toMatchObject([
    { code: "INVALID_CONFIGURATION" },
  ]);
});

test("a transaction in which a handler hangs is taken back before the attack says so", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  const app = start(() => ({
    invoice: ({ id }, { finish }) =>
      finish(async (tx) => {
        await database.save(tx, id);
        await vi.advanceTimersByTimeAsync(10_000);
        await new Promise(() => {});
      }),
    mail: async () => {},
    reminder: async () => {},
  }));

  try {
    await expect(
      app.attack({
        act: ({ jobs: calls }) => calls.invoice({ id: "o1" }, none),
        check: () => {},
      }),
    ).rejects.toThrow("Or it waits for a lock that somebody else holds");
  } finally {
    vi.useRealTimers();
  }

  expect(database.open.size).toBe(0);
  expect(database.rows).toEqual([]);
});

test("what a dead worker has open is closed before the next one begins, also when it never gives up", async () => {
  const open = { now: 0, most: 0 };
  const found: number[] = [];
  const heard: unknown[] = [];
  let closing = 0;
  let gaveUp = 0;

  const app = start(({ send }) => ({
    invoice: async ({ id }) => {
      found.push(closing);
      open.now += 1;
      open.most = Math.max(open.most, open.now);

      try {
        await send(id);
      } finally {
        closing += 1;
        await wait(5);
        closing -= 1;
        open.now -= 1;
      }
    },
    mail: async ({ id }) => {
      // Far more often than an attack listens to it.
      for (let times = 0; times < 1_000; times += 1) {
        try {
          await send(id);

          return;
        } catch (error) {
          heard.push(error);
        }
      }

      gaveUp += 1;
    },
    reminder: async () => {},
  }));

  await app.attack({
    troubles: 1,
    act: async ({ jobs: calls }) => {
      await calls.invoice({ id: "o1" }, none);
      await calls.mail({ id: "o2" }, none);
    },
    check: ({ world }) => {
      expect(world.sent.toSorted()).toEqual(["o1", "o2"]);
      expect(open.now).toBe(0);
    },
  });

  expect(Math.max(...found)).toBe(0);
  expect(heard).not.toEqual([]);
  // At some time nobody answers a dead one any more, because it would never end.
  expect(gaveUp).toBe(0);
  // The slow one is still there when the next one begins, as in real life.
  expect(open.most).toBe(2);
});

test("a dead worker that asks for `finish` again and again is not answered for ever", async () => {
  const heard: string[] = [];
  let gaveUp = 0;

  const app = start(({ send }) => ({
    invoice: async ({ id }, { finish }) => {
      // Far more often than an attack listens to it.
      for (let times = 0; times < 1_000; times += 1) {
        try {
          await finish(() => send(id));

          return;
        } catch (error) {
          if (!String(error).includes("the worker is dead")) {
            throw error;
          }

          heard.push(String(error));
        }
      }

      gaveUp += 1;
    },
    mail: async () => {},
    reminder: async () => {},
  }));

  await app.attack({
    troubles: 1,
    act: ({ jobs: calls }) => calls.invoice({ id: "o1" }, none),
    check: () => {},
  });

  expect(heard).not.toEqual([]);
  expect(gaveUp).toBe(0);
});

test("a function that a service is given ends with its worker, whatever it catches", async () => {
  const saved: string[] = [];

  const app = simulate(new Relay({ store: database.store, jobs }), {
    tx: "real",
    world: (calls) => ({
      ...createWorld(calls),
      begin: async (run: () => Promise<string>) => {
        saved.push(await run());
      },
    }),
    work: ({ begin, send }): Work => ({
      invoice: ({ id }) =>
        begin(async () => {
          try {
            await send(id);
          } catch (error) {
            return String(error);
          }

          return "sent";
        }),
      mail: async () => {},
      reminder: async () => {},
    }),
  });

  await app.attack({
    act: ({ jobs: calls }) => calls.invoice({ id: "o1" }, none),
    check: () => {},
  });

  expect(new Set(saved)).toEqual(
    new Set(["sent", "Error: send is down", "Error: send timed out"]),
  );
});

test("a transaction that is given again later is one no more", async () => {
  // As with a driver by hand, which gives a connection of the pool itself.
  const connection: MemoryTransaction = { undo: [] };

  const store = {
    ...database.store,
    transaction: <Value>(run: (tx: MemoryTransaction) => Promise<Value>) =>
      run(connection),
  };

  const app = simulate(new Relay({ store, jobs }), {
    tx: "real",
    world: () => ({
      write: async (_: MemoryTransaction, id: string) => {
        database.rows.push(id);
      },
    }),
    work: ({ write }): Work => ({
      invoice: async ({ id }, { finish }) => {
        await finish(async () => {});
        await write(connection, id);
        await write(connection, id);
      },
      mail: async () => {},
      reminder: async () => {},
    }),
  });

  const attack = app.attack({
    act: async ({ jobs: calls }) => {
      database.rows.length = 0;
      await calls.invoice({ id: "o1" }, none);
    },
    // Only a death between the two is told, so each of them has to be a step.
    check: () => expect(database.rows).not.toHaveLength(1),
  });

  await expect(attack).rejects.toThrow("to not have a length of 1");
});

/** Attacks the handler of one invoice, with these services beside the usual ones. */
const attackInvoice = async <More extends object>(
  more: () => More,
  invoice: (services: Services & More) => Work["invoice"],
  { check = () => {} }: { check?: (world: Services & More) => void } = {},
) => {
  const app = simulate(new Relay({ store: database.store, jobs }), {
    tx: "real",
    world: (calls) => ({ ...createWorld(calls), ...more() }),
    work: (services): Work => ({
      invoice: invoice(services),
      mail: async () => {},
      reminder: async () => {},
    }),
  });

  await app.attack({
    act: ({ jobs: calls }) => calls.invoice({ id: "o1" }, none),
    check: ({ world }) => {
      check(world);
    },
  });
};

test("whatever a dead worker asks for fails when it waits for the answer, and not before", async () => {
  const caught = { times: 0, over: 0 };

  const createLog = () => {
    const lines: string[] = [];

    return {
      log: {
        lines,
        insert: () => ({ values: async () => lines.push("a line") }),
        count: () => lines.length,
      },
    };
  };

  await attackInvoice(
    createLog,
    ({ log, send }) =>
      async ({ id }) => {
        try {
          await send(id);
        } catch (error) {
          caught.times += 1;
          // None of this may throw at once: what comes after it would not be done.
          log.count();
          await log
            .insert()
            .values()
            .catch(() => 0);
          caught.over += 1;

          throw error;
        }
      },
    { check: ({ sent }) => expect(sent).toEqual(["o1"]) },
  );

  expect(caught.times).toBeGreaterThan(5);
  // The worker may die in the line of the log, too, and then the rest of it is not done.
  expect(caught.over).toBe(caught.times);
});

test("a dead worker hears that its try is over", async () => {
  const heard = new Set<boolean>();

  await attackInvoice(
    () => ({}),
    ({ send }) =>
      async ({ id }, { signal }) => {
        while (!signal.aborted) {
          try {
            await send(id);

            return;
          } catch (error) {
            await wait(20);

            if (String(error).includes("the worker is dead")) {
              heard.add(signal.aborted);
            }
          }
        }
      },
  );

  expect(heard).toEqual(new Set([true]));
});

test("a service is given the same function each time, and a class as it is", async () => {
  class User {
    name = "";
  }

  const heard = new Set<unknown>();

  const createBus = () => {
    const tables = new Map<unknown, string>([[User, "users"]]);
    const listeners = new Set<unknown>();

    return {
      find: async (table: unknown) => tables.get(table) ?? "nothing",
      on: async (listener: () => Promise<void>) => listeners.add(listener),
      off: async (listener: () => Promise<void>) => listeners.delete(listener),
    };
  };

  await attackInvoice(createBus, ({ find, on, off }) => async () => {
    const listener = async () => {};

    heard.add(await find(User));
    await on(listener);
    heard.add(await off(listener));
  });

  expect(heard).toEqual(new Set(["users", true]));
});

test("a function that nobody waits for may end with its worker without a word", async () => {
  const unhandled: unknown[] = [];
  const inside: unknown[] = [];
  const hear = (error: unknown) => unhandled.push(error);

  process.on("unhandledRejection", hear);

  try {
    await attackInvoice(
      () => ({
        begin: async (run: () => unknown) => {
          run();
        },
      }),
      ({ begin, send }) =>
        async ({ id }) => {
          await begin(async () => {
            try {
              await send(id);
            } catch (error) {
              inside.push(error);
            }
          });
          await nextTurn();
        },
    );

    await nextTurn();
  } finally {
    process.off("unhandledRejection", hear);
  }

  expect(inside).not.toEqual([]);
  expect(unhandled).toEqual([]);
});

test("a slow worker that dies in the end has closed everything before the check", async () => {
  const open = { now: 0 };

  await attackInvoice(
    () => ({}),
    ({ send }) =>
      async ({ id }) => {
        open.now += 1;

        try {
          await send(id);
          await send(`${id} too`);
        } finally {
          await wait(5);
          open.now -= 1;
        }
      },
    { check: () => expect(open.now).toBe(0) },
  );
});

test("a handler that looks first and then writes is found over a real database, too", async () => {
  const rows: string[] = [];

  const told = attackInvoice(
    () => {
      rows.length = 0;

      return {
        has: async (id: string) => rows.includes(id),
        add: async (id: string) => rows.push(id),
      };
    },
    ({ has, add }) =>
      async ({ id }, { job: { attempt } }) => {
        // Neither of them waits for the other: the first one is slow by itself, and the second one a little.
        await wait(attempt > 1 ? 80 : 300);

        if (await has(id)) {
          return;
        }

        await add(id);
      },
    { check: () => expect(rows.length).toBeLessThan(2) },
  );

  await expect(told).rejects.toThrow("has, but it takes too long");
});

test("what answers at once still does, also for a dead worker", async () => {
  const caught = { times: 0, over: 0 };
  const texts = new Set<string>();

  const createClock = () => {
    const time = { now: 0 };

    return {
      isTaken: () => false,
      clock: {
        now: () => {
          time.now += 1;

          return time.now;
        },
      },
      rare: { name: () => "a name", isTaken: () => false },
    };
  };

  await attackInvoice(
    createClock,
    ({ clock, isTaken, rare, send }) =>
      async ({ id }) => {
        const begun = clock.now();

        try {
          await send(id);
        } catch (error) {
          caught.times += 1;

          while (isTaken()) {
            // Whoever holds the name lets go of it soon.
          }

          texts.add(`${clock.now() - begun}`);

          // Only a dead one comes here, so nobody knows yet how these two answer.
          if (String(error).includes("the worker is dead")) {
            texts.add(`It says: ${rare.name()}`);

            try {
              // As good as for ever, and it has to end.
              for (let times = 0; times < 10_000; times += 1) {
                rare.isTaken();
              }
            } catch (ended) {
              texts.add(`It ended with ${String(ended)}`);
            }
          }

          caught.over += 1;

          throw error;
        }
      },
  );

  expect(caught.times).toBeGreaterThan(5);
  expect(caught.over).toBe(caught.times);
  expect(texts).toEqual(
    new Set([
      "1",
      "It says: Error: the worker is dead",
      "It ended with Error: the worker is dead",
    ]),
  );
});

test("what answers at once is no transaction, also when it could begin one", async () => {
  const rows: string[] = [];

  const told = attackInvoice(
    () => {
      rows.length = 0;

      return {
        manager: {
          // As the manager of an ORM has it.
          fork: () => ({
            rollback: async () => {},
            insert: async (row: string) => rows.push(row),
          }),
        },
      };
    },
    ({ manager }) =>
      async ({ id }) => {
        const mine = manager.fork();

        await mine.insert(id);
        await mine.insert(`${id} too`);
      },
    { check: () => expect(rows).toHaveLength(2) },
  );

  await expect(told).rejects.toThrow("manager.fork.insert");
});

test("a slow start of the database is no reason to wait for longer", async () => {
  let last: Promise<unknown> = Promise.resolve();
  let isFirst = true;

  /** One lock for all, as of a row. */
  const lock = async () => {
    const free = Promise.withResolvers<null>();
    const before = last;

    last = free.promise;
    await before;

    return () => {
      free.resolve(null);
    };
  };

  const app = start(({ send }) => ({
    invoice: async ({ id }) => {
      const unlock = await lock();

      try {
        await send(id);
      } finally {
        unlock();
      }
    },
    mail: async () => {},
    reminder: async () => {},
  }));

  const begun = performance.now();

  await app.attack({
    troubles: 1,
    act: async ({ jobs: calls }) => {
      await wait(isFirst ? 1_000 : 0);
      isFirst = false;
      await calls.invoice({ id: "o1" }, none);
    },
    check: ({ world }) => expect(world.sent).toEqual(["o1"]),
  });

  expect(performance.now() - begun).toBeLessThan(2_500);
});

test("a connection that is given at once can be given back, also by a dead worker", async () => {
  const open = { now: 0 };

  const createClient = () => ({
    db: {
      // As TypeORM has it.
      createRunner: () => {
        open.now += 1;

        return {
          query: async () => {},
          release: async () => {
            open.now -= 1;
          },
        };
      },
    },
  });

  await attackInvoice(
    createClient,
    ({ db, send }) =>
      async ({ id }) => {
        const runner = db.createRunner();

        try {
          await runner.query();
          await send(id);
        } finally {
          await runner.release();
        }
      },
    { check: () => expect(open.now).toBe(0) },
  );
});
