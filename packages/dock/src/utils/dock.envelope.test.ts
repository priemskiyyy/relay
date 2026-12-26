import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { linear } from "src/senders/linear";
import { stripe } from "src/senders/stripe";
import { bare } from "src/utils/bare";
import { startConnect } from "src/utils/connect.fixture";
import { createRequest } from "src/utils/createRequest.fixture";
import { dock } from "src/utils/dock";
import { follow } from "src/utils/follow";
import { planEvent } from "src/utils/internal/planEvent";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { toText } from "src/utils/toText";
import { describe, expect, test } from "vitest";
import { z } from "zod";

const secrets = ["a-long-secret"];
const account = z.object({ account: z.string() });

const events = { "invoice.paid": z.unknown() };

const paid = {
  id: "evt_1",
  type: "invoice.paid",
  account: "acct_1",
  data: { object: { total: 5 } },
};

/** Through the door, as Stripe would send it. */
const receive = async (jobs: {
  stripe: (request: Request) => Promise<Response>;
}) => {
  const request = await createRequest(stripe({ secrets }), paid);
  const { status } = await jobs.stripe(request);

  return status;
};

/** An app that looks at a shop whenever it is paid. Which one it is stands only around the event. */
const startLooks = (
  store: ReturnType<typeof memory>,
  envelope: z.ZodType<{ account: string | number }>,
) => {
  const looks: string[] = [];

  const shop = follow({
    on: ["invoice.*"],
    data: z.unknown(),
    envelope,
    id: (_, { account: of }) => `${of}`,
  });

  const relay = new Relay({
    store,
    jobs: { webhooks: dock({ stripe: stripe({ secrets, follow: { shop } }) }) },
  });

  const look = async ({ id }: { id: string }) => {
    looks.push(id);
  };

  return {
    looks,
    jobs: relay.jobs.webhooks,
    worker: relay.worker({
      webhooks: { stripe: { follow: { shop: { look, everyone: () => [] } } } },
    }),
  };
};

/** The input of the first order that this event asks for. */
const readOrder = async (sender: ReturnType<typeof stripe>) => {
  const [heard] = sender.spec.read({
    headers: new Headers(),
    json: paid,
  });

  if (heard === undefined) {
    throw new Error("there is no event");
  }

  const planned = await planEvent(
    sender,
    { ...heard, signed: "" },
    { name: "stripe", keep: "90d" },
  );

  return (planned.own ?? planned.others[0])?.input;
};

describe("what stands around an event", () => {
  test("is read with your schema, and the handler is told", async () => {
    const { app, done } = startConnect(memory(), account);

    await app.receive.webhooks.stripe(
      "invoice.paid",
      { total: 5 },
      { event: { id: "evt_1", envelope: { account: "acct_1" } } },
    );
    await app.run();

    expect(done).toEqual([
      { total: 5, id: "evt_1", envelope: { account: "acct_1" } },
    ]);
  });

  test("nobody who does not ask is told, and it is not stored", async () => {
    const stored = await readOrder(stripe({ secrets, events }));

    expect(stored).toMatchObject({ data: { total: 5 } });
    expect(stored).not.toHaveProperty("envelope");

    const asked = await readOrder(
      stripe({ secrets, events, envelope: account }),
    );

    // As they wrote it, and without the data, which stands there already.
    expect(asked).toHaveProperty("envelope", {
      id: "evt_1",
      type: "invoice.paid",
      account: "acct_1",
      data: {},
    });

    const told: object[] = [];

    const relay = new Relay({
      store: memory(),
      jobs: { webhooks: dock({ stripe: stripe({ secrets, events }) }) },
    });

    const app = simulate(relay, {
      world: () => ({}),
      work: () => ({
        webhooks: {
          stripe: {
            "invoice.paid": async (_, { event }) => {
              told.push(event);
            },
            missed: null,
          },
        },
      }),
    });

    await app.receive.webhooks.stripe("invoice.paid", {});
    await app.run();

    expect(told).toHaveLength(1);
    expect(told[0]).not.toHaveProperty("envelope");
  });

  test("one that changed fails with the place, and a replay does it when the schema is right again", async () => {
    const store = memory();
    const strict = startConnect(store, z.object({ account: z.number() }));

    expect(await receive(strict.jobs)).toBe(200);

    await strict.worker.drain();

    expect(strict.done).toEqual([]);

    const [failed] = await strict.jobs.failed();

    expect(failed).toMatchObject({ attempt: 1 });
    expect(failed?.reason).toContain(
      "stripe changed what stands around invoice.paid: account: ",
    );

    const right = startConnect(store, account);

    expect(await right.jobs.replay()).toBe(1);

    await right.worker.drain();

    expect(right.done).toEqual([
      { total: 5, id: "evt_1", envelope: { account: "acct_1" } },
    ]);
  });

  test("an event from before you asked says so, unless your schema can live without it", async () => {
    const store = memory();

    const before = new Relay({
      store,
      jobs: { webhooks: dock({ stripe: stripe({ secrets, events }) }) },
    });

    expect(await receive(before.jobs.webhooks)).toBe(200);

    const after = startConnect(store, account);

    await after.worker.drain();

    expect(after.done).toEqual([]);

    const [failed] = await after.jobs.failed();

    expect(failed?.reason).toContain(
      "nothing is there of what stood around this invoice.paid of stripe. It came before you asked for it, or they say nothing there: ",
    );

    const patient = startConnect(store, account.optional());

    expect(await patient.jobs.replay()).toBe(1);

    await patient.worker.drain();

    expect(patient.done).toEqual([
      { total: 5, id: "evt_1", envelope: undefined },
    ]);
  });

  test("a lost one that they list has it too", async () => {
    const { app, done, listed } = startConnect(memory(), account);

    listed.push({
      id: "evt_7",
      type: "invoice.paid",
      created: Math.floor(Date.now() / 1_000),
      account: "acct_7",
      data: { object: { total: 7 } },
    });

    await app.advance("2d");

    expect(done).toEqual([
      { total: 7, id: "evt_7", envelope: { account: "acct_7" } },
    ]);
  });
});

describe("whom an event is about", () => {
  const customer = follow({
    on: ["customer.*"],
    data: z.object({ customer: z.string() }),
    envelope: account,
    id: ({ customer: id }, { account: of }) => `${of}/${id}`,
  });

  test("may stand around it, as with the accounts of others", async () => {
    const looks: string[] = [];

    const relay = new Relay({
      store: memory(),
      jobs: {
        webhooks: dock({ stripe: stripe({ secrets, follow: { customer } }) }),
      },
    });

    const app = simulate(relay, {
      world: () => ({}),
      work: () => ({
        webhooks: {
          stripe: {
            follow: {
              customer: {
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

    await app.receive.webhooks.stripe(
      "customer.updated",
      { customer: "cus_1" },
      { event: { envelope: { account: "acct_1" } } },
    );
    await app.run();

    expect(looks).toEqual(["acct_1/cus_1"]);

    // At once, and not only after a job has read the event once more.
    const shop = follow({
      on: ["invoice.*"],
      data: z.unknown(),
      envelope: account,
      id: (_, { account: of }) => of,
    });

    expect(await readOrder(stripe({ secrets, follow: { shop } }))).toEqual({
      sender: "stripe",
      topic: "shop",
      id: "acct_1",
    });
  });

  test("one that cannot be read keeps what stood around it, for the replay", async () => {
    const wrong = follow({
      on: ["invoice.*"],
      data: z.object({ total: z.number() }),
      envelope: z.object({ account: z.number() }),
      id: (_, { account: of }) => `${of}`,
    });

    const whys = [
      await wrong.read({ total: 5 }, { account: "acct_1" }),
      await wrong.read({}, { account: 1 }),
      await wrong.read({ total: 5 }),
    ].map((whom) => {
      if (whom.status === "known") {
        return whom.ids.join(" ");
      }

      return whom.why;
    });

    expect(whys).toEqual([
      expect.stringMatching(/^envelope\.account: /),
      expect.stringMatching(/^total: /),
      expect.stringMatching(/^envelope: /),
    ]);

    const stored = await readOrder(stripe({ secrets, follow: { wrong } }));

    expect(stored).toMatchObject({
      topic: "wrong",
      envelope: { account: "acct_1" },
    });

    const modest = follow({
      on: ["invoice.*"],
      data: z.object({ id: z.number() }),
      id: ({ id }) => `${id}`,
    });

    const without = await readOrder(stripe({ secrets, follow: { modest } }));

    expect(without).toMatchObject({ topic: "modest" });
    expect(without).not.toHaveProperty("envelope");
  });

  test("and after you have made your schema right, a replay finds it", async () => {
    const store = memory();
    const before = startLooks(store, z.object({ account: z.number() }));

    expect(await receive(before.jobs)).toBe(200);

    await before.worker.drain();

    const [failed] = await before.jobs.failed();

    expect(failed?.reason).toContain(
      "so it does not say which shop it is about: envelope.account: ",
    );

    const after = startLooks(store, account);

    expect(await after.jobs.replay()).toBe(1);

    await after.worker.drain();
    await after.worker.drain();

    expect(after.looks).toEqual(["acct_1"]);
  });
});

describe("a sender of your own, at the start", () => {
  const sent = z.object({
    id: z.string(),
    type: z.string(),
    total: z.number().optional(),
  });

  /** Gives whatever `around` finds in what they sent, and writes no order without a total. */
  const own = (around: (json: unknown) => { envelope?: unknown }) =>
    sender({
      proof: bare({ header: "x-own", as: "hex" }),
      read: ({ json }) => {
        const { id, type } = sent.parse(json);

        return [{ id, type, at: null, data: json, ...around(json) }];
      },
      write: ({ id, type, data, envelope }) => ({
        json: {
          id,
          type,
          meta: envelope,
          ...(type === "order.paid" && {
            total: z.object({ total: z.number() }).parse(data).total,
          }),
        },
      }),
    });

  const start = (
    names: string[],
    around: (json: unknown) => { envelope?: unknown },
  ) => {
    const mine = own(around)({
      secrets,
      envelope: account,
      events: Object.fromEntries(names.map((name) => [name, z.unknown()])),
    });

    return () => dock({ mine });
  };

  const inMeta = (json: unknown) => ({ envelope: pick(json, "meta") });

  test("may say it in one field, which is empty in a made up event", () => {
    expect(start(["ping"], inMeta)).not.toThrow();
  });

  test("may be unable to make up an event, because it needs its data", () => {
    expect(start(["order.paid"], inMeta)).not.toThrow();
    expect(start(["order.paid"], () => ({}))).not.toThrow();
  });

  test("may say something around some of its events only, whichever comes first", () => {
    const some = (json: unknown) => {
      if (pick(json, "type") === "ping") {
        return {};
      }

      return { envelope: {} };
    };

    expect(start(["ping", "paid"], some)).not.toThrow();
    expect(start(["paid", "ping"], some)).not.toThrow();
    expect(start(["ping"], some)).toThrow("mine says nothing around");

    // What a follow listens to counts too, also when a star stands for its name.
    const startFollow =
      (on: string, asked: { envelope?: typeof account } = {}) =>
      () =>
        dock({
          mine: own(some)({
            secrets,
            events: { paid: z.unknown() },
            ...asked,
            follow: {
              shop: follow({
                on: [on],
                data: z.unknown(),
                envelope: account,
                id: (_, { account: of }) => of,
              }),
            },
          }),
        });

    expect(startFollow("order.*")).not.toThrow();
    expect(startFollow("*")).not.toThrow();
    expect(startFollow("ping")).toThrow("mine says nothing around");

    // Each asks for itself. That your handlers find something helps nobody else.
    expect(startFollow("ping", { envelope: account })).toThrow(
      "mine says nothing around",
    );
  });
});

/** What a handler is told to stand around an event that came like this. */
const tellAround = async (json: object) => {
  const told: unknown[] = [];

  const mine = sender({
    proof: bare({ header: "x-mine", as: "hex" }),
    read: ({ json: sent }) => [
      {
        id: "1",
        type: "paid",
        at: null,
        data: {},
        envelope: pick(sent, "account"),
      },
    ],
    write: ({ envelope = null }) => ({ json: { account: envelope } }),
  })({
    secrets,
    envelope: z.string().nullish(),
    events: { paid: z.unknown() },
  });

  const relay = new Relay({
    store: memory(),
    jobs: { webhooks: dock({ mine }) },
  });

  await relay.jobs.webhooks.mine(await createRequest(mine, json));

  await relay
    .worker({
      webhooks: {
        mine: {
          paid: async (_, { event }) => {
            told.push(event.envelope);
          },
        },
      },
    })
    .drain();

  return told;
};

test("nothing is what they said, and not what nobody kept", async () => {
  expect(await tellAround({ account: null })).toEqual([null]);
  expect(await tellAround({})).toEqual([undefined]);
});

test("a schema that is missing is told at once, because the types say that it is there", () => {
  // An app without `exactOptionalPropertyTypes` may write this by hand.
  const missing: { envelope?: typeof account } = {};

  Object.assign(missing, { envelope: undefined });

  expect(() => stripe({ secrets, events, ...missing })).toThrow(
    "`envelope` is undefined. Give a schema, or leave it out.",
  );

  expect(() =>
    follow({ on: ["a"], data: z.unknown(), id: () => "1", ...missing }),
  ).toThrow("`envelope` is undefined. Give a schema, or leave it out.");
});

/** Says only around some of its events whose they are. */
const mixedSender = sender({
  proof: bare({ header: "x-mixed", as: "hex" }),
  read: ({ json }) => {
    const heard = {
      id: toText(pick(json, "id")),
      type: "invoice.paid",
      at: null,
      data: {},
    };

    if (pick(json, "account") === undefined) {
      return [heard];
    }

    return [{ ...heard, envelope: json }];
  },
  write: ({ id }) => ({ json: { id, account: "a" } }),
});

describe("a sender that says everything in its data", () => {
  const issue = z.object({ data: z.object({ title: z.string() }) });

  test("is told at the start that nothing stands around it", () => {
    const start = (asked: Parameters<typeof dock>[0]) => () => dock(asked);

    const it = follow({ on: ["Issue.*"], data: issue, id: () => null });

    // Who asks for nothing is told nothing.
    expect(
      start({ linear: linear({ secrets, follow: { it } }) }),
    ).not.toThrow();

    expect(
      start({
        linear: linear({
          secrets,
          envelope: account,
          events: { "Issue.create": issue },
        }),
      }),
    ).toThrow(
      "linear says nothing around its events: all of it stands in the data. Take `envelope` away.",
    );

    const stars: ("Issue.*" | "*")[] = ["Issue.*", "*"];

    for (const on of stars) {
      expect(
        start({
          linear: linear({
            secrets,
            follow: {
              it: follow({
                on: [on],
                data: issue,
                envelope: account,
                id: (_, { account: of }) => of,
              }),
            },
          }),
        }),
      ).toThrow("linear says nothing around its events");
    }
  });

  test("one that says something only around some of them needs a schema that can live without it", async () => {
    const told: unknown[] = [];

    const mixed = mixedSender({
      secrets,
      events,
      envelope: account.optional(),
    });

    const relay = new Relay({
      store: memory(),
      jobs: { webhooks: dock({ mixed }) },
    });

    const { webhooks } = relay.jobs;

    const worker = relay.worker({
      webhooks: {
        mixed: {
          "invoice.paid": async (_, { event }) => {
            told.push(event.envelope);
          },
        },
      },
    });

    for (const json of [{ id: "1" }, { id: "2", account: "acct_1" }]) {
      const { status } = await webhooks.mixed(await createRequest(mixed, json));

      expect(status).toBe(200);
    }

    await worker.drain();

    expect(new Set(told)).toEqual(new Set([undefined, { account: "acct_1" }]));
  });
});
