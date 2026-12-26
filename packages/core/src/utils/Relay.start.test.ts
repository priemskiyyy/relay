import { setTimeout } from "node:timers/promises";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { Relay } from "src/utils/Relay";
import { openShop, shopJobs } from "src/utils/shop.fixture";
import { expect, test, vi } from "vitest";

const invoice = (id: string) => ({ order: { id } });

test("start works, and stop waits for what is under way", async () => {
  const { jobs, relay, store, createWork } = openShop();
  const begun = Promise.withResolvers<void>();
  const mail = Promise.withResolvers<void>();
  const done: string[] = [];

  const worker = relay.worker(
    createWork({
      sendInvoice: async ({ order: { id } }) => {
        begun.resolve();
        await mail.promise;
        done.push(id);
      },
    }),
  );

  worker.start({ look: "1ms" });
  worker.start({ look: "1ms" });
  await jobs.billing.sendInvoice(invoice("1"), { tx: "none" });
  await begun.promise;

  const stopped = worker.stop().then(() => done.push("stopped"));

  await jobs.billing.sendInvoice(invoice("2"), { tx: "none" });
  await setTimeout(5);
  mail.resolve();
  await stopped;

  expect(done).toEqual(["1", "stopped"]);
  expect(await store.waiting()).toContainEqual({
    task: "billing.sendInvoice",
    count: 1,
  });
});

test("stop does not wait for the next look", async () => {
  const { relay, createWork } = openShop();
  const worker = relay.worker(createWork({}));

  worker.start({ look: "1h" });
  await setTimeout(5);

  const stopped = worker.stop().then(() => "stopped");

  expect(await Promise.race([stopped, setTimeout(1_000, "waits")])).toBe(
    "stopped",
  );
});

test("a worker that was stopped can start again", async () => {
  const { jobs, relay, createWork } = openShop();
  const done = Promise.withResolvers<string>();

  const worker = relay.worker(
    createWork({
      sendInvoice: async ({ order: { id } }) => {
        done.resolve(id);
      },
    }),
  );

  worker.start();

  const stopped = worker.stop();

  worker.start();
  await stopped;
  await jobs.billing.sendInvoice(invoice("1"), { tx: "none" });

  expect(await done.promise).toBe("1");
  await worker.stop();
});

test("no more than atOnce run together", async () => {
  const { jobs, relay, createWork } = openShop();
  const running = { now: 0, most: 0, sum: 0 };

  await jobs.photos.resize.many(
    Array.from({ length: 30 }, (_, index) => ({ album: `${index}` })),
    { tx: "none" },
  );

  const all = Promise.withResolvers<void>();

  const worker = relay.worker(
    createWork({
      resize: async () => {
        running.now += 1;
        running.most = Math.max(running.most, running.now);
        await setTimeout(1);
        running.now -= 1;
        running.sum += 1;

        if (running.sum === 30) {
          all.resolve();
        }
      },
    }),
  );

  worker.start({ atOnce: 3, look: "1ms" });
  await all.promise;
  await worker.stop();

  expect(running).toEqual({ now: 0, most: 3, sum: 30 });
});

test("a machine does only the groups it is given", async () => {
  const { jobs, relay, store, createWork } = openShop();
  const done = Promise.withResolvers<void>();

  await jobs.billing.sendInvoice(invoice("1"), { tx: "none" });
  await jobs.photos.resize({ album: "a" }, { tx: "none" });

  const worker = relay.worker(
    createWork({
      resize: async () => {
        done.resolve();
      },
    }),
  );

  worker.start({ only: new Set(["photos"]), look: "1ms" });
  await done.promise;
  await worker.stop();

  expect(await store.waiting()).toEqual([
    { task: "billing.sendInvoice", count: 1 },
  ]);
});

test("a wrong start is refused at once", () => {
  const { relay, createWork } = openShop();
  const worker = relay.worker(createWork({}));

  expect(() => callUntyped(worker.start, { only: ["photo"] })).toThrow(
    'group "photo"',
  );
  expect(() => worker.start({ atOnce: 0 })).toThrow("atOnce is 0");
});

test("while the database is away, it looks less often and goes on after", async () => {
  vi.useFakeTimers();

  try {
    const { store, createWork } = openShop();
    const looks: number[] = [];
    const database = { isDown: true };

    const relay = new Relay({
      jobs: shopJobs,
      store: {
        ...store,
        due: async (tasks) => {
          looks.push(Date.now());

          if (database.isDown) {
            throw new Error("database is down");
          }

          return store.due(tasks);
        },
      },
    });

    const heard: string[] = [];
    const begun = Date.now();

    const worker = relay.worker(createWork({}), {
      onError: (error, { during }) => {
        heard.push(`${during}: ${String(error)}`);

        throw new Error("nor does the report work");
      },
    });

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    worker.start();
    await vi.advanceTimersByTimeAsync(3_000);

    expect(looks.map((at) => at - begun)).toEqual([0, 400, 1_200, 2_800]);
    expect(heard).toHaveLength(4);
    expect(heard[0]).toBe("look: Error: database is down");
    expect(spy).toHaveBeenCalledTimes(8);

    database.isDown = false;
    await vi.advanceTimersByTimeAsync(4_000);
    expect(looks.length).toBeGreaterThan(5);
    await worker.stop();
  } finally {
    vi.useRealTimers();
  }
});

test("a kind of job that cannot be taken does not stop the others", async () => {
  const { store, jobs, createWork } = openShop();
  const done = Promise.withResolvers<void>();
  const albums: string[] = [];
  const heard: string[] = [];

  const relay = new Relay({
    jobs: shopJobs,
    store: {
      ...store,
      take: async (asked) => {
        if (asked.task === "billing.sendInvoice") {
          throw new Error("statement timeout");
        }

        return store.take(asked);
      },
    },
  });

  await jobs.billing.sendInvoice(invoice("1"), { tx: "none" });
  await jobs.photos.resize({ album: "a" }, { tx: "none" });

  const worker = relay.worker(
    createWork({
      resize: async ({ album }) => {
        albums.push(album);

        if (album === "b") {
          done.resolve();
        }
      },
    }),
    { onError: (error) => heard.push(String(error)) },
  );

  await expect(worker.drain()).rejects.toThrow("statement timeout");
  expect(albums).toEqual(["a"]);

  await jobs.photos.resize({ album: "b" }, { tx: "none" });
  worker.start({ look: "1ms" });
  await done.promise;
  await worker.stop();

  expect(new Set(heard)).toEqual(new Set(["Error: statement timeout"]));
});

test("a report that fails later is caught as well", async () => {
  const { store, createWork } = openShop();
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const reported = Promise.withResolvers<void>();

  const relay = new Relay({
    jobs: shopJobs,
    store: {
      ...store,
      due: async () => {
        throw new Error("database is down");
      },
    },
  });

  const report = async () => {
    reported.resolve();

    throw new Error("nor does the report work");
  };

  // Vitest fails when nobody hears a rejection.
  const options = { onError: report };
  const worker = relay.worker(createWork({}), options);

  worker.start({ look: "1h" });
  await reported.promise;
  await worker.stop();

  expect(spy).toHaveBeenCalledTimes(2);
  spy.mockRestore();
});

test("stop also stops a drain", async () => {
  const { jobs, relay, createWork } = openShop();

  const albums = Array.from({ length: 50 }, (_, index) => ({
    album: `${index}`,
  }));

  const count = { done: 0 };

  await jobs.photos.resize.many(albums, { tx: "none" });

  const worker = relay.worker(
    createWork({
      resize: async () => {
        await setTimeout(1);
        count.done += 1;
      },
    }),
  );

  const drained = worker.drain();

  await setTimeout(1);
  await worker.stop();

  const { done } = count;

  expect(await drained).toBe(done);
  expect(done).toBeLessThan(50);
  expect(await worker.drain()).toBe(50 - done);
});

/** A shop whose database is far away, so every look and every answer takes a while. */
const openFarShop = () => {
  const { store, createWork } = openShop();
  const { promise: taken, resolve: tell } = Promise.withResolvers<void>();
  const history: string[] = [];

  const relay = new Relay({
    jobs: shopJobs,
    store: {
      ...store,
      due: async (tasks) => {
        await setTimeout(10);

        return store.due(tasks);
      },
      take: async (question) => {
        const answer = await store.take(question);

        history.push("take");
        tell();
        await setTimeout(30);

        return answer;
      },
    },
  });

  return { relay, jobs: relay.jobs, createWork, taken, history };
};

test.each(["under way", "just taken"])(
  "a drain beside a worker that has started also does what a job that is %s orders",
  async (when) => {
    const { jobs, relay, createWork, taken } = openFarShop();
    const begun = Promise.withResolvers<void>();
    const albums: string[] = [];

    const worker = relay.worker(
      createWork({
        sendInvoice: async ({ order: { id } }) => {
          begun.resolve();
          // The worker looks once more, finds nothing, and pauses for its hour.
          await setTimeout(50);
          await jobs.photos.resize({ album: id }, { tx: "none" });
        },
        resize: async ({ album }) => {
          albums.push(album);
        },
      }),
    );

    await jobs.billing.sendInvoice(invoice("1"), { tx: "none" });
    worker.start({ look: "1h" });
    // The database has given it away, and this worker has not heard of it yet.
    await (when === "just taken" ? taken : begun.promise);
    await worker.drain();

    const done = [...albums];

    await worker.stop();

    expect(done).toEqual(["1"]);
  },
);

test("whoever only looks keeps no drain from its end", async () => {
  const { relay, createWork } = openFarShop();
  const worker = relay.worker(createWork({}));

  expect(await Promise.all([worker.drain(), worker.drain()])).toEqual([0, 0]);

  // Before one of its looks is over, a drain begins the next, and the other way round.
  worker.start({ look: "1ms" });
  await worker.drain();
  await worker.stop();
});

test.each(["a worker", "a drain"])(
  "after `stop`, %s takes nothing more, and does what it had taken",
  async (who) => {
    const { jobs, relay, createWork, taken, history } = openFarShop();

    const worker = relay.worker(
      createWork({
        sendInvoice: async () => {
          history.push("sent");
        },
        resize: async () => {
          history.push("resized");
        },
      }),
    );

    await jobs.billing.sendInvoice(invoice("1"), { tx: "none" });
    await jobs.photos.resize({ album: "a" }, { tx: "none" });

    const drained = who === "a drain" ? worker.drain() : worker.start();

    // The first of two kinds is on its way from the database.
    await taken;
    await worker.stop();
    history.push("stopped");
    await drained;
    await setTimeout(80);

    expect(history).toEqual(["take", "sent", "stopped"]);
  },
);

test("a machine may look once in a month", async () => {
  const { store, createWork } = openShop();
  const count = { looks: 0 };

  const relay = new Relay({
    jobs: shopJobs,
    store: {
      ...store,
      due: async (tasks) => {
        count.looks += 1;

        return store.due(tasks);
      },
    },
  });

  const worker = relay.worker(createWork({}));

  worker.start({ look: "30d" });
  await setTimeout(20);
  await worker.stop();

  expect(count.looks).toBe(1);
});
