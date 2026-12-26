import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { stripe } from "src/senders/stripe";
import { acme } from "src/utils/acme.fixture";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { createRequest } from "src/utils/createRequest.fixture";
import { dock } from "src/utils/dock";
import { follow } from "src/utils/follow";
import { createShop } from "src/utils/shop.fixture";
import { describe, expect, test } from "vitest";
import { z } from "zod";

const secrets = ["a-long-secret"];
const onlyId = z.object({ id: z.string() });

describe("one webhook", () => {
  test("is done once, however often it comes, and its customer is looked at", async () => {
    const { app, paid, looks } = createShop();
    const data = { id: "in_1", total: 5, customer: "cus_1" };
    const event = { id: "evt_1" };
    const { stripe: send } = app.receive.webhooks;

    expect(await send("invoice.paid", data, { times: 3, event })).toEqual([
      200, 200, 200,
    ]);

    await app.run();

    expect(await send("invoice.paid", data, { event })).toEqual([200]);

    await app.run();

    expect(paid).toEqual([{ total: 5, id: "evt_1" }]);
    expect(new Set(looks)).toEqual(new Set(["cus_1"]));
  });

  test("says what became of it", async () => {
    const { app, notes } = createShop();
    const { stripe: send } = app.receive.webhooks;
    const event = { id: "evt_1" };

    await send("invoice.paid", { id: "in_1", total: 5 }, { times: 2, event });

    expect(notes).toEqual([
      {
        answer: "queued",
        sender: "stripe",
        event: { id: "evt_1", type: "invoice.paid" },
      },
      {
        answer: "duplicate",
        sender: "stripe",
        event: { id: "evt_1", type: "invoice.paid" },
      },
    ]);
  });

  test("its handler is told the id, the type and the time, besides all tools of Relay", async () => {
    const told: unknown[] = [];

    const relay = new Relay({
      store: memory(),
      jobs: {
        webhooks: dock({ acme: acme({ secrets, events: { refund: onlyId } }) }),
      },
    });

    const app = simulate(relay, {
      world: () => ({}),
      work: () => ({
        webhooks: {
          acme: {
            refund: async (data, { event, job }) => {
              told.push([data, event, job.attempt]);
            },
          },
        },
      }),
    });

    await app.receive.webhooks.acme(
      "refund",
      { id: "r_1" },
      { event: { id: "e_1" } },
    );
    await app.run();

    expect(told).toEqual([
      [{ id: "r_1" }, { id: "e_1", type: "refund", at: null }, 1],
    ]);
  });

  test("its handler gets what your schema made of it", async () => {
    const seen: number[] = [];
    const amount = z.object({ total: z.string().transform(Number) });

    const relay = new Relay({
      store: memory(),
      jobs: {
        webhooks: dock({ acme: acme({ secrets, events: { refund: amount } }) }),
      },
    });

    const app = simulate(relay, {
      world: () => ({}),
      work: () => ({
        webhooks: {
          acme: {
            refund: async ({ total }) => {
              seen.push(total);
            },
          },
        },
      }),
    });

    await app.receive.webhooks.acme("refund", { total: "5" });
    await app.run();

    expect(seen).toEqual([5]);
  });

  test("five events about one customer are one look, and one about nobody is none", async () => {
    const { app, looks } = createShop();
    const { stripe: send } = app.receive.webhooks;

    await send("customer.created", { customer: "cus_1" });
    await send("customer.updated", { customer: "cus_1" });
    await send("customer.subscription.created", { customer: "cus_1" });
    await send("customer.deleted", {});
    await app.run();

    expect(looks).toEqual(["cus_1"]);
  });

  test("one event may be about many", async () => {
    const looks: string[] = [];

    const relay = new Relay({
      store: memory(),
      jobs: {
        webhooks: dock({
          acme: acme({
            secrets,
            follow: {
              order: follow({
                on: ["order.*"],
                data: z.object({ ids: z.array(z.string()) }),
                id: ({ ids }) => ids,
              }),
            },
          }),
        }),
      },
    });

    const app = simulate(relay, {
      world: () => ({}),
      work: () => ({
        webhooks: {
          acme: {
            follow: {
              order: {
                look: async ({ id }) => {
                  looks.push(id);
                },
                everyone: () => [],
              },
            },
          },
        },
      }),
    });

    await app.receive.webhooks.acme("order.paid", { ids: ["1", "2", "1", ""] });
    await app.run();

    expect(looks).toEqual(["1", "2"]);
  });

  test("customer.* is no customer_entitlement", async () => {
    const { app } = createShop();

    await expect(
      callUntyped(
        app.receive.webhooks.stripe,
        "customer_entitlement.updated",
        {},
      ),
    ).rejects.toThrow('nobody listens to "customer_entitlement.updated"');
  });

  test("what comes about somebody while a look at them runs is looked at after it, and never beside it", async () => {
    const story: string[] = [];

    const relay = new Relay({
      store: memory(),
      jobs: {
        webhooks: dock({
          stripe: stripe({
            secrets,
            follow: {
              customer: follow({
                on: ["customer.*"],
                data: onlyId,
                id: ({ id }) => id,
              }),
            },
          }),
        }),
      },
    });

    const app = simulate(relay, {
      world: () => ({}),
      work: () => ({
        webhooks: {
          stripe: {
            follow: {
              customer: {
                everyone: () => [],
                look: async () => {
                  story.push("begins");

                  if (story.length === 1) {
                    const { stripe: send } = app.receive.webhooks;

                    await send("customer.updated", { id: "cus_1" });
                    await send("customer.deleted", { id: "cus_1" });
                    beside.push(app.run());
                    await new Promise((resolve) => {
                      setTimeout(resolve, 20);
                    });
                  }

                  story.push("ends");
                },
              },
            },
          },
        },
      }),
    });

    const beside: Promise<number>[] = [];

    await app.receive.webhooks.stripe("customer.created", { id: "cus_1" });
    await app.run();
    await Promise.all(beside);

    expect(story).toEqual(["begins", "ends", "begins", "ends"]);
  });

  test("an id that is too long for a key is stored all the same, and known again", async () => {
    const { app, paid } = createShop();
    const event = { id: "x".repeat(5_000) };

    await app.receive.webhooks.stripe(
      "invoice.paid",
      { id: "in_1", total: 5 },
      { times: 2, event },
    );
    await app.run();

    expect(paid).toEqual([{ total: 5, id: event.id }]);
  });

  test.each([
    ["a zero character", "evt_\0"],
    ["half of an emoji", "evt_\uD83D"],
  ])("an id with %s is stored all the same, and known again", async (_, id) => {
    const { app, notes } = createShop();

    const answers = await app.receive.webhooks.stripe(
      "invoice.paid",
      { id: "in_1", total: 5 },
      { times: 2, event: { id } },
    );

    expect(answers).toEqual([200, 200]);
    expect(notes.map(({ answer }) => answer)).toEqual(["queued", "duplicate"]);
  });

  test("with an id of its own is known again long after its sender gave up", async () => {
    const { app, notes } = createShop();

    const send = async () =>
      app.receive.webhooks.stripe(
        "invoice.paid",
        { id: "in_1", total: 5 },
        { event: { id: "evt_1" } },
      );

    await send();
    await app.advance("30d");
    await send();

    expect(notes.map(({ answer }) => answer)).toEqual(["queued", "duplicate"]);
  });

  test("an empty id of a customer is nobody, and no job that fails", async () => {
    const { app, looks } = createShop();

    await app.receive.webhooks.stripe("customer.created", { customer: "" });
    await app.run();

    expect(looks).toEqual([]);
    expect(await app.jobs.webhooks.failed()).toEqual([]);
  });

  test("neither is what is no text, when nobody has checked the types", async () => {
    const seen: string[] = [];

    const keep = (ids: string[]) => ids;

    const thing = follow({
      on: ["*"],
      data: z.object({ id: z.unknown() }),
      id: ({ id }) => callUntyped(keep, [id, "o_1"]),
    });

    const webhooks = dock({ acme: acme({ secrets, follow: { thing } }) });

    const app = simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
      world: () => ({}),
      work: () => ({
        webhooks: {
          acme: {
            follow: {
              thing: {
                look: async ({ id }) => {
                  seen.push(id);
                },
                everyone: () => [],
              },
            },
          },
        },
      }),
    });

    await app.receive.webhooks.acme("refund", { id: 7 });
    await app.run();

    expect(seen).toEqual(["o_1"]);
    expect(await app.jobs.webhooks.failed()).toEqual([]);
  });

  test("a handler may be the method of a class, and needs its `this`", async () => {
    class Till {
      back: string[] = [];

      async refund({ id }: { id: string }) {
        this.back.push(id);
      }
    }

    const till = new Till();

    const relay = new Relay({
      store: memory(),
      jobs: {
        webhooks: dock({ acme: acme({ secrets, events: { refund: onlyId } }) }),
      },
    });

    const app = simulate(relay, {
      world: () => ({}),
      work: () => ({ webhooks: { acme: till } }),
    });

    await app.receive.webhooks.acme("refund", { id: "r_1" });
    await app.run();

    expect(till.back).toEqual(["r_1"]);
  });

  test("with a character that no database takes is stored, and only that one is replaced", async () => {
    const mine = acme({ secrets, events: { refund: z.unknown() } });
    const seen: unknown[] = [];

    const relay = new Relay({
      store: memory(),
      jobs: { webhooks: dock({ acme: mine }) },
    });

    const refund = async (data: unknown) => {
      seen.push(data);
    };

    const ask = async () =>
      relay.jobs.webhooks.acme(
        await createRequest(mine, {
          id: "p_\0",
          kind: "refund",
          body: { note: "a\0b\ud800" },
        }),
      );

    const answers = [await (await ask()).json(), await (await ask()).json()];

    await relay.worker({ webhooks: { acme: { refund } } }).drain();

    expect(answers).toEqual([{ answer: "queued" }, { answer: "duplicate" }]);
    expect(seen).toEqual([{ note: "a\ufffdb\ufffd" }]);
  });

  test("without a word about the thing itself, the handler is given `null`", async () => {
    const mine = acme({ secrets, events: { refund: z.unknown() } });
    const seen: unknown[] = [];

    const relay = new Relay({
      store: memory(),
      jobs: { webhooks: dock({ acme: mine }) },
    });

    const refund = async (data: unknown) => {
      seen.push(data);
    };

    const request = await createRequest(mine, { id: "r_1", kind: "refund" });
    const answer = await relay.jobs.webhooks.acme(request);

    await relay.worker({ webhooks: { acme: { refund } } }).drain();

    expect(answer.status).toBe(200);
    expect(seen).toEqual([null]);
  });

  test("a follower alone says whether it asked for a look", async () => {
    const { app, notes } = createShop();
    const { stripe: send } = app.receive.webhooks;

    await send("customer.created", { customer: "cus_1" });
    await send("customer.updated", { customer: "cus_1" });
    await send("customer.updated", {});

    expect(notes.map(({ answer }) => answer)).toEqual([
      "queued",
      "duplicate",
      "ignored",
    ]);
  });

  test("asks for a look in one topic, while the other one waits already", async () => {
    const answers: string[] = [];
    const about = { data: onlyId, id: ({ id }: { id: string }) => id };

    const webhooks = dock(
      {
        acme: acme({
          secrets,
          follow: {
            order: follow({ ...about, on: ["order.*", "refund"] }),
            refund: follow({ ...about, on: ["refund"] }),
          },
        }),
      },
      { onReceive: ({ answer }) => answers.push(answer) },
    );

    const { jobs } = new Relay({ store: memory(), jobs: { webhooks } });

    const send = async (kind: string) =>
      jobs.webhooks.acme(
        await createRequest(acme({ secrets }), { kind, body: { id: "o_1" } }),
      );

    await send("order.paid");
    await send("refund");
    await send("refund");

    expect(answers).toEqual(["queued", "queued", "duplicate"]);
  });

  test("a new look does not make a known event a new one", async () => {
    const { app, notes } = createShop();
    const { stripe: send } = app.receive.webhooks;
    const data = { id: "in_1", total: 5, customer: "cus_1" };
    const event = { id: "evt_1" };

    await send("invoice.paid", data, { event });
    await app.run();
    await send("invoice.paid", data, { event });

    expect(notes.map(({ answer }) => answer)).toEqual(["queued", "duplicate"]);
  });

  test("the names of two senders keep their events apart", async () => {
    const seen: string[] = [];

    const relay = new Relay({
      store: memory(),
      jobs: {
        webhooks: dock({
          one: acme({ secrets, events: { refund: onlyId } }),
          two: acme({ secrets, events: { refund: onlyId } }),
        }),
      },
    });

    const app = simulate(relay, {
      world: () => ({}),
      work: () => ({
        webhooks: {
          one: {
            refund: async () => {
              seen.push("one");
            },
          },
          two: {
            refund: async () => {
              seen.push("two");
            },
          },
        },
      }),
    });

    const event = { id: "e_1" };

    await app.receive.webhooks.one("refund", { id: "r_1" }, { event });
    await app.receive.webhooks.two("refund", { id: "r_1" }, { event });
    await app.run();

    expect(seen).toEqual(["one", "two"]);
  });
});

test("nobody wants it: yes to them, and a note for you", async () => {
  const { app, notes } = createShop();

  const request = await createRequest(stripe({ secrets }), {
    id: "evt_1",
    type: "payout.paid",
    data: { object: {} },
  });

  const answer = await app.jobs.webhooks.stripe(request);

  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({ answer: "ignored" });

  expect(notes).toEqual([
    {
      answer: "ignored",
      sender: "stripe",
      event: { id: "evt_1", type: "payout.paid" },
    },
  ]);
});
