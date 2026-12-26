import { job, Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { acme } from "src/utils/acme.fixture";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { dock } from "src/utils/dock";
import { follow } from "src/utils/follow";
import { createShop } from "src/utils/shop.fixture";
import { startOldVersion } from "src/utils/startOldVersion.fixture";
import { startVersion } from "src/utils/startVersion.fixture";
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";

const secrets = ["a-long-secret"];
const onlyId = z.object({ id: z.string() });

describe("a shape that changed", () => {
  test("fails at once with the place, and is done by a replay when the schema is right again", async () => {
    const { app, paid } = createShop();

    await app.receive.webhooks.stripe("invoice.paid", {
      id: "in_1",
      // They have changed it: in JSON this is `null`.
      total: Number.NaN,
    });
    await app.run();

    const [failed] = await app.jobs.webhooks.failed();

    expect(failed).toMatchObject({ attempt: 1 });
    expect(failed?.reason).toContain(
      "stripe changed the shape of invoice.paid: total: ",
    );
    expect(paid).toEqual([]);
    expect(await app.jobs.webhooks.replay()).toBe(1);
  });

  test("when it no longer says whom it is about, the event itself is done, and a job says so", async () => {
    const { app, paid } = createShop();

    // They have changed it: a customer was a text before.
    await callUntyped(
      app.receive.webhooks.stripe,
      "invoice.paid",
      { id: "in_1", total: 5, customer: 7 },
      { times: 2, event: { id: "evt_1" } },
    );
    await app.run();

    expect(paid).toEqual([{ total: 5, id: "evt_1" }]);

    const reasons = (await app.jobs.webhooks.failed()).map(
      ({ reason }) => reason,
    );

    expect(reasons).toEqual([
      expect.stringContaining(
        "stripe changed the shape of invoice.paid, so it does not say which customer it is about: customer: ",
      ),
    ]);
  });

  test("a schema that is right again looks at them after a replay", async () => {
    const store = memory();
    const before = startVersion(store, z.object({ id: z.number() }));

    expect(await before.receive("order.paid", { id: "o_1" })).toBe(200);

    await before.worker.drain();

    expect(await before.jobs.failed()).toHaveLength(1);

    const after = startVersion(store, onlyId);

    await after.worker.drain();

    expect(after.looks).toEqual([]);
    expect(await after.jobs.replay()).toBe(1);

    await after.worker.drain();

    expect(after.looks).toEqual(["o_1"]);
    expect(await after.jobs.failed()).toEqual([]);
  });

  test("an `id` that throws is no reason to refuse the webhook", async () => {
    const webhooks = dock({
      acme: acme({
        secrets,
        follow: {
          order: follow({
            on: ["order.*"],
            data: onlyId,
            id: () => {
              throw new Error("no idea");
            },
          }),
        },
      }),
    });

    const app = simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
      world: () => ({}),
      work: () => ({
        webhooks: {
          acme: {
            follow: { order: { look: async () => {}, everyone: () => [] } },
          },
        },
      }),
    });

    const { acme: send } = app.receive.webhooks;

    expect(await send("order.paid", { id: "o_1" })).toEqual([200]);

    await app.run();

    const [failed] = await app.jobs.webhooks.failed();

    expect(failed?.reason).toContain("which order it is about: no idea");
  });
});

test("a handler that fails is tried again, and then kept with its reason", async () => {
  const { app } = createShop({ retry: { times: 0 } });

  await app.receive.webhooks.stripe("invoice.paid", { id: "in_1", total: -1 });
  await app.run();

  expect(await app.jobs.webhooks.failed()).toMatchObject([
    { reason: "less than nothing" },
  ]);
});

test("a look and a handler wait longer and longer, until they are back after half an hour", async () => {
  const seen: string[] = [];
  const about = follow({ on: ["*"], data: onlyId, id: ({ id }) => id });

  const webhooks = dock({
    acme: acme({ secrets, events: { refund: onlyId }, follow: { about } }),
  });

  vi.spyOn(console, "error").mockImplementation(() => {});

  const app = simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
    world: () => ({ isDown: true }),
    work: (world) => {
      const see = (what: string) => async () => {
        if (world.isDown) {
          throw new Error("their API is away");
        }

        seen.push(what);
      };

      return {
        webhooks: {
          acme: {
            // Nobody sends it again, so it is worth as much patience.
            refund: see("the refund"),
            follow: { about: { look: see("a look"), everyone: () => [] } },
          },
        },
      };
    },
  });

  await app.receive.webhooks.acme("refund", { id: "r_1" });
  await app.advance("30m");
  app.world.isDown = false;
  await app.advance("10m");

  expect(seen.toSorted()).toEqual(["a look", "the refund"]);
});

test("a job that somebody else has stored under this name says so, and stops nobody", async () => {
  const store = memory();

  vi.spyOn(console, "error").mockImplementation(() => {});

  const before = new Relay({
    store,
    jobs: { webhooks: job({ input: z.object({ to: z.string() }) }) },
  });

  await before.jobs.webhooks({ to: "ada" }, { tx: "none" });

  const webhooks = dock({
    acme: acme({ secrets, events: { refund: onlyId } }),
  });

  const relay = new Relay({ store, jobs: { webhooks } });

  await relay
    .worker({ webhooks: { acme: { refund: async () => {} } } })
    .drain();

  const failed = await relay.jobs.webhooks.failed();

  expect(failed).toHaveLength(1);
  expect(failed[0]?.reason).toContain("Dock did not write this");
});

describe("during a deploy", () => {
  test("a machine with the old version leaves what it does not know to the others", async () => {
    const store = memory();
    const old = startOldVersion(store);
    const next = startVersion(store, onlyId);

    await next.receive("order.paid", { id: "o_1" });
    await next.receive("refund", { id: "r_1" });
    await old.worker.drain();

    expect(await old.jobs.failed()).toEqual([]);

    await store.advanceTo("2m", next.worker.drain);

    expect(next.looks).toEqual(["o_1"]);
    expect(next.refunds).toEqual(["r_1"]);
  });

  test("for an hour. After that nobody wants it, and it is kept", async () => {
    const store = memory();
    const old = startOldVersion(store);
    const next = startVersion(store, onlyId);

    await next.receive("order.paid", { id: "o_1" });
    await next.receive("refund", { id: "r_1" });
    await store.advanceTo("59m", old.worker.drain);

    expect(await old.jobs.failed()).toEqual([]);

    await store.advanceTo("61m", old.worker.drain);

    const failed = await old.jobs.failed();

    expect(failed.map(({ reason }) => reason).toSorted()).toEqual([
      "nobody follows order of acme any more",
      "nobody listens to refund of acme any more",
    ]);
  });
});

test("a job that has waited for hours is no job that nobody wants", async () => {
  const store = memory();
  const old = startOldVersion(store);
  const next = startVersion(store, onlyId);

  await next.receive("refund", { id: "r_1" });
  await store.advanceTo("61m", async () => {});
  await old.worker.drain();
  await store.advanceTo("2m", next.worker.drain);

  expect(await next.jobs.failed()).toEqual([]);
  expect(next.refunds).toEqual(["r_1"]);
});

describe("from time to time", () => {
  test("once a day everybody is looked at, whether something came or not", async () => {
    const { app, looks } = createShop();

    await app.advance("49h");

    expect(looks).toEqual(["cus_9", "cus_9"]);
  });

  test("or as often as you say", async () => {
    const { app, looks } = createShop({ again: "6h" });

    await app.advance("25h");

    expect(looks).toHaveLength(4);
  });

  test("hundreds of customers are looked at, now when you ask", async () => {
    const ids = Array.from({ length: 450 }, (_, at) => `cus_${at}`);
    const { app, looks } = createShop({ ids });

    await app.jobs.webhooks.again();
    await app.run();

    expect(looks.toSorted()).toEqual(ids.toSorted());
  });

  test("an app that cannot say whom it follows in one topic still looks at the others", async () => {
    const looks: string[] = [];

    vi.spyOn(console, "error").mockImplementation(() => {});

    const about = follow({ on: ["*"], data: onlyId, id: ({ id }) => id });

    const webhooks = dock({
      one: acme({ secrets, follow: { broken: about, whole: about } }),
      two: acme({ secrets, follow: { whole: about } }),
    });

    const look = async ({ id }: { id: string }) => {
      looks.push(id);
    };

    const app = simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
      world: () => ({}),
      work: () => ({
        webhooks: {
          one: {
            follow: {
              broken: {
                look,
                everyone: () => {
                  throw new Error("the database is away");
                },
              },
              whole: { look, everyone: () => ["1"] },
            },
          },
          two: {
            follow: { whole: { look, everyone: async () => new Set(["2"]) } },
          },
        },
      }),
    });

    await app.jobs.webhooks.again();
    await app.run();

    expect(looks).toEqual(["1", "2"]);
  });

  test("what is no list, and what is no id, says so", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const about = follow({ on: ["*"], data: onlyId, id: ({ id }) => id });

    const webhooks = dock({
      one: acme({ secrets, follow: { text: about, empty: about } }),
    });

    const look = async () => {};

    const store = memory();
    const relay = new Relay({ store, jobs: { webhooks } });

    const worker = callUntyped(relay.worker, {
      webhooks: {
        one: {
          follow: {
            text: { look, everyone: () => "cus_1" },
            empty: { look, everyone: () => [""] },
          },
        },
      },
    });

    await relay.jobs.webhooks.again();
    await store.advanceTo("3h", worker.drain);

    const failed = await relay.jobs.webhooks.failed();

    expect(failed.map(({ reason }) => reason).toSorted()).toEqual([
      "one.follow.empty.everyone gave something that is no id.",
      "one.follow.text.everyone has to answer with a list, a cursor or an async generator.",
    ]);
  });
});
