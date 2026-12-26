import { setTimeout } from "node:timers/promises";
import { job, Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { Cause, Data, Effect, Exit, Layer, Option, Scope } from "effect";
import type { EffectHandlers } from "src/types/EffectHandlers";
import { effect } from "src/utils/effect";
import {
  Mail,
  openShop,
  type shopJobs,
  Transaction,
} from "src/utils/shop.fixture";
import { expect, test, vi } from "vitest";
import { z } from "zod";

type ShopWork = EffectHandlers<typeof shopJobs, Transaction>;

const createWork = ({
  sendInvoice = () => Effect.void,
  remind = () => Effect.void,
  resize = () => Effect.void,
}: Partial<ShopWork["billing"] & Pick<ShopWork, "resize">>) => ({
  billing: { sendInvoice, remind },
  resize,
});

/** Does everything that is due, and closes the scope of the worker. */
const drain = (
  { worker }: ReturnType<typeof openShop>,
  work: Partial<ShopWork["billing"] & Pick<ShopWork, "resize">>,
) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { drain: run } = yield* worker(createWork(work), {
          look: "1h",
          onError: () => {},
        });

        return yield* Effect.promise(run);
      }),
    ),
  );

test("a layer gives the mail, and finish saves the rows and the end as one", async () => {
  const shop = openShop();
  const { jobs, worker, save, rows, store } = shop;
  const sent: string[] = [];

  const mail = Layer.succeed(Mail, {
    send: (to) => Effect.sync(() => sent.push(to)),
  });

  const program = Effect.gen(function* () {
    const { drain: run } = yield* worker({
      billing: {
        sendInvoice: ({ order }, { job, finish }) =>
          Effect.gen(function* () {
            const { send } = yield* Mail;

            yield* send(`${order} ${job.attempt}`);
            yield* finish(save(order));
          }),
        remind: () => Effect.void,
      },
      resize: () => Effect.void,
    });

    yield* jobs.billing.sendInvoice({ order: "1" }, { tx: "none" });
    yield* Effect.promise(run);
  });

  await Effect.runPromise(Effect.scoped(program).pipe(Effect.provide(mail)));

  expect([sent, rows]).toEqual([["1 1"], ["1"]]);
  expect(await store.waiting()).toEqual([{ task: "billing.remind", count: 1 }]);
});

test("a save that fails undoes the rows, and the job is tried again", async () => {
  const shop = openShop();
  const { jobs, save, rows, store } = shop;

  await Effect.runPromise(
    jobs.billing.sendInvoice({ order: "1" }, { tx: "none" }),
  );

  const work: ShopWork["billing"]["sendInvoice"] = (
    { order },
    { job, finish },
  ) =>
    finish(
      Effect.gen(function* () {
        yield* save(`${order} ${job.attempt}`);

        if (job.attempt === 1) {
          return yield* Effect.fail(new Error("the row is locked"));
        }

        return null;
      }),
    );

  await drain(shop, { sendInvoice: work });
  expect(rows).toEqual([]);

  store.advance("1m");
  await drain(shop, { sendInvoice: work });
  expect(rows).toEqual(["1 2"]);
  expect(await store.waiting()).toEqual([{ task: "billing.remind", count: 1 }]);
});

test("what fails in finish is caught with its type, and nothing was saved", async () => {
  const shop = openShop();
  const { jobs, save, rows } = shop;

  class Locked extends Data.TaggedError("Locked") {}

  await Effect.runPromise(jobs.resize({ photo: 1 }, { tx: "none" }));

  await drain(shop, {
    resize: (_, { finish }) =>
      finish(Effect.andThen(save("lost"), Effect.fail(new Locked()))).pipe(
        Effect.catchTag("Locked", () => finish(save("kept"))),
      ),
  });

  expect(rows).toEqual(["kept"]);
});

test("a job that somebody else has saves nothing", async () => {
  const shop = openShop();
  const { jobs, save, rows, store } = shop;
  const errors: string[] = [];

  await Effect.runPromise(jobs.resize({ photo: 1 }, { tx: "none" }));

  await drain(shop, {
    resize: (_, { finish }) =>
      Effect.gen(function* () {
        store.advance("1h");
        yield* Effect.promise(() =>
          store.take({
            task: "resize",
            limit: 1,
            lease: 60_000,
            most: 9,
            perLane: null,
          }),
        );
        yield* finish(save("lost"));
      }).pipe(
        Effect.tapCause((cause) =>
          Effect.sync(() => errors.push(Cause.pretty(cause))),
        ),
      ),
  });

  expect(rows).toEqual([]);
  expect(errors[0]).toContain("no longer yours");
});

test("the tag of an error and its message are the reason, and fail and later are effects", async () => {
  const shop = openShop();
  const { jobs, relay, store } = shop;

  class MailDown extends Data.TaggedError("MailDown")<{ message: string }> {}

  await Effect.runPromise(
    Effect.all([
      jobs.billing.sendInvoice({ order: "1" }, { tx: "none" }),
      jobs.resize({ photo: 1 }, { tx: "none" }),
      jobs.resize({ photo: 2 }, { tx: "none" }),
    ]),
  );

  const work: Parameters<typeof drain>[1] = {
    sendInvoice: () => Effect.fail(new MailDown({ message: "no answer" })),
    resize: ({ photo }, { fail, later }) => {
      if (photo === 1) {
        return fail("no such photo");
      }

      return later("2h");
    },
  };

  await drain(shop, work);
  store.advance("1m");
  await drain(shop, work);

  const failed = await Effect.runPromise(
    Effect.all([jobs.billing.sendInvoice.failed(), jobs.resize.failed()]),
  );

  expect(failed.flat().map(({ reason }) => reason)).toEqual([
    "MailDown: no answer",
    "no such photo",
  ]);
  expect(await store.due(["resize"])).toEqual([]);
  expect(await Effect.runPromise(jobs.resize.replay())).toBe(1);
  expect(await relay.jobs.resize.failed()).toEqual([]);
});

test("what later and fail say counts, also when the handler catches everything", async () => {
  const shop = openShop();

  await Effect.runPromise(shop.jobs.resize({ photo: 1 }, { tx: "none" }));

  await drain(shop, {
    resize: (_, { fail }) =>
      Effect.catchCause(fail("no such photo"), () => Effect.void),
  });

  expect(await shop.relay.jobs.resize.failed()).toMatchObject([
    { reason: "no such photo" },
  ]);
});

test("each try has a scope, which closes with it", async () => {
  const shop = openShop();
  const said: string[] = [];

  await Effect.runPromise(
    shop.jobs.resize.many([{ photo: 1 }, { photo: 2 }], { tx: "none" }),
  );

  await drain(shop, {
    resize: ({ photo }) =>
      Effect.gen(function* () {
        yield* Effect.acquireRelease(
          Effect.sync(() => said.push(`open ${photo}`)),
          () => Effect.sync(() => said.push(`close ${photo}`)),
        );
        said.push(`use ${photo}`);
      }),
  });

  expect(said.filter((line) => line.endsWith("1"))).toEqual([
    "open 1",
    "use 1",
    "close 1",
  ]);
  expect(said).toHaveLength(6);
});

test("closing the scope takes nothing more, and waits for what is under way", async () => {
  const { jobs, store, worker } = openShop();
  const { end } = store;
  const begun = Promise.withResolvers<null>();
  const go = Promise.withResolvers<null>();
  const said: string[] = [];
  const scope = Scope.makeUnsafe();

  // The end of a job takes its time too.
  vi.spyOn(store, "end").mockImplementation(async (...given) => {
    await setTimeout(20);

    return end(...given);
  });

  await Effect.runPromise(jobs.resize({ photo: 1 }, { tx: "none" }));

  await Effect.runPromise(
    Scope.provide(
      worker(
        createWork({
          resize: ({ photo }) =>
            Effect.promise(async () => {
              begun.resolve(null);
              await go.promise;
              said.push(`photo ${photo}`);
            }),
        }),
        { look: "10ms" },
      ),
      scope,
    ),
  );

  await begun.promise;

  const closed = Effect.runPromise(Scope.close(scope, Exit.void)).then(() =>
    said.push("closed"),
  );

  await Effect.runPromise(jobs.resize({ photo: 2 }, { tx: "none" }));
  // Long enough to close, if it did not wait, and to take the second one.
  await setTimeout(50);
  expect(said).toEqual([]);
  go.resolve(null);
  await closed;

  expect(said).toEqual(["photo 1", "closed"]);
  expect(await store.list({ task: "resize", state: "DONE" })).toHaveLength(1);
});

test("a try that takes too long is interrupted, and its save is undone", async () => {
  const { store, save, rows } = openShop();
  const said: string[] = [];

  const relay = new Relay({
    store,
    jobs: { slow: job({ input: z.object({}), timeout: "50ms" }) },
  });

  const { jobs, worker } = effect(relay, { tx: Transaction });

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { drain: run } = yield* worker(
          {
            slow: (_, { finish }) =>
              finish(Effect.andThen(save("lost"), Effect.never)).pipe(
                Effect.onInterrupt(() =>
                  Effect.sync(() => said.push(`${rows.length} rows`)),
                ),
              ),
          },
          { look: "1h" },
        );

        yield* jobs.slow({}, { tx: "none" });
        yield* Effect.promise(run);
      }),
    ),
  );

  expect([rows, said]).toEqual([[], ["0 rows"]]);
  expect(await store.waiting()).toMatchObject([{ task: "slow", count: 1 }]);
});

test("a try that took too long is over before the services of the worker are gone", async () => {
  const seen: string[] = [];

  const mail = Layer.effect(
    Mail,
    Effect.acquireRelease(
      Effect.succeed({
        send: (to: string) => Effect.sync(() => seen.push(to)),
      }),
      () => Effect.sync(() => seen.push("no more mail")),
    ),
  );

  const resize = () =>
    Effect.gen(function* () {
      const { send } = yield* Mail;

      return yield* Effect.onInterrupt(Effect.never, () =>
        Effect.andThen(Effect.sleep("50 millis"), send("sorry")),
      );
    });

  const relay = new Relay({
    store: memory(),
    jobs: { resize: job({ input: z.object({}), timeout: "20ms" }) },
  });

  const { jobs, worker } = effect(relay, { tx: Transaction });

  await Effect.runPromise(jobs.resize({}, { tx: "none" }));
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { drain: run } = yield* worker({ resize }, { look: "1h" });

        yield* Effect.promise(run);
      }),
    ).pipe(Effect.provide(mail)),
  );

  expect(seen).toEqual(["sorry", "no more mail"]);
});

test("an answer that is an effect was forgotten, so the job is not done", async () => {
  const shop = openShop();
  const { jobs, store, save, rows } = shop;

  await Effect.runPromise(
    jobs.billing.sendInvoice({ order: "o1" }, { tx: "none" }),
  );
  await drain(shop, {
    // `map` where `flatMap` was meant.
    sendInvoice: (_, { finish }) =>
      Effect.map(Effect.succeed("ada"), (to) => finish(save(to))),
  });

  expect(rows).toEqual([]);

  const [kept] = await store.list({
    task: "billing.sendInvoice",
    state: "WAITING",
  });

  expect(kept?.reason).toContain("flatMap");
});

test("handlers may be the methods of a class", async () => {
  const { jobs, worker } = openShop();
  const seen: number[] = [];

  class Billing {
    sendInvoice = () => Effect.void;
    remind = () => Effect.void;
  }

  class Work {
    billing = new Billing();
    #seen = seen;

    resize({ photo }: { photo: number }) {
      return Effect.sync(() => this.#seen.push(photo));
    }
  }

  await Effect.runPromise(jobs.resize({ photo: 4 }, { tx: "none" }));
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { drain: run } = yield* worker(new Work(), { look: "1h" });

        yield* Effect.promise(run);
      }),
    ),
  );

  expect(seen).toEqual([4]);
});

test("a job is no part of the span in which its worker was started", async () => {
  const { jobs, worker } = openShop();
  const seen: boolean[] = [];

  await Effect.runPromise(jobs.resize({ photo: 4 }, { tx: "none" }));

  const start = worker(
    createWork({
      resize: () =>
        Effect.map(Effect.option(Effect.currentSpan), (span) => {
          seen.push(Option.isSome(span));
        }),
    }),
    { look: "1h" },
  );

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { drain: run } = yield* Effect.withSpan(start, "start");

        yield* Effect.promise(run);
      }),
    ),
  );

  expect(seen).toEqual([false]);
});
