import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { shopify } from "src/senders/shopify";
import { stripe } from "src/senders/stripe";
import type { Note } from "src/types/Note";
import { acme } from "src/utils/acme.fixture";
import { bare } from "src/utils/bare";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { createRequest } from "src/utils/createRequest.fixture";
import { dock } from "src/utils/dock";
import { follow } from "src/utils/follow";
import { toReason } from "src/utils/internal/toReason";
import { sender } from "src/utils/sender";
import { createShop } from "src/utils/shop.fixture";
import { token } from "src/utils/token";
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";

const secrets = ["a-long-secret"];
const invoice = z.object({ id: z.string(), total: z.number() });
const shop = stripe({ secrets, events: { "invoice.paid": invoice } });
const paid = { id: "evt_1", type: "invoice.paid", data: { object: {} } };

const post = (body: BodyInit, headers: HeadersInit = {}) =>
  new Request("http://localhost/webhooks", { method: "POST", body, headers });

test("a time that is no number is too old, and not new for ever", async () => {
  const proof = bare({ header: "x-mine", as: "hex", at: () => Number.NaN });
  const delivery = { headers: new Headers(), body: "{}", now: Date.now() };
  const headers = new Headers(await proof.sign(delivery, "a-long-secret"));

  expect(await proof.refuse({ ...delivery, headers }, secrets)).toBe("too old");
});

describe("a request that is refused", () => {
  test.for([
    { proof: bare({ header: "x-mine", as: "hex" }), said: "" },
    {
      proof: bare({ header: "x-mine", as: "hex", prefix: "sha256=" }),
      said: "sha256=",
    },
    { proof: token({ header: "x-mine" }), said: "" },
  ])("an empty header is no signature, %#", async ({ proof, said }) => {
    const headers = new Headers({ "x-mine": said });

    expect(
      await proof.refuse({ headers, body: "{}", now: Date.now() }, secrets),
    ).toBe("no signature");
  });

  test("a stranger, a cut body, no JSON, too much and an old one: nothing is stored", async () => {
    const { app, notes } = createShop({ largest: 100 });
    const { stripe: door } = app.jobs.webhooks;
    const { headers } = await createRequest(shop, paid);
    const old = Date.now() - 6 * 60_000;

    const answers = [
      await door(post("{}")),
      await door(post("{}", headers)),
      await door(await createRequest(shop, "no json")),
      await door(post("x".repeat(101))),
      await door(await createRequest(shop, paid, { now: old })),
    ];

    expect(answers.map(({ status }) => status)).toEqual([
      401, 401, 400, 413, 401,
    ]);

    expect(await Promise.all(answers.map((answer) => answer.text()))).toEqual([
      '{"answer":"refused","reason":"no signature"}',
      '{"answer":"refused","reason":"wrong signature"}',
      '{"answer":"refused","reason":"unreadable"}',
      '{"answer":"refused","reason":"too large"}',
      '{"answer":"refused","reason":"too old"}',
    ]);

    expect(notes).toEqual([
      { answer: "refused", sender: "stripe", reason: "no signature" },
      { answer: "refused", sender: "stripe", reason: "wrong signature" },
      { answer: "refused", sender: "stripe", reason: "unreadable" },
      { answer: "refused", sender: "stripe", reason: "too large" },
      { answer: "refused", sender: "stripe", reason: "too old" },
    ]);

    expect(await app.run()).toBe(0);
  });

  test("a body without an end is left alone at the limit, and not read into the memory", async () => {
    const { app } = createShop({ largest: 10_000 });
    const count = { pulled: 0 };

    const endless = new ReadableStream({
      pull: (controller) => {
        count.pulled += 1;
        controller.enqueue(new Uint8Array(1_000));
      },
    });

    // The types of the browser do not know that Node asks for `duplex`.
    const init = { method: "POST", body: endless, duplex: "half" };

    const { status } = await app.jobs.webhooks.stripe(
      new Request("http://localhost/webhooks", init),
    );

    expect(status).toBe(413);
    expect(count.pulled).toBeLessThan(20);
  });

  test("a stream that uses the same piece of memory again and again is read right", async () => {
    const { app } = createShop();
    const bytes = new TextEncoder().encode(JSON.stringify(paid));
    const piece = new Uint8Array(1);
    let at = 0;

    // So Dock keeps none of the pieces. A thousand small ones need far more memory than what is in them.
    const body = new ReadableStream(
      {
        pull: (controller) => {
          const byte = bytes[at];

          if (byte === undefined) {
            controller.close();

            return;
          }

          piece[0] = byte;
          at += 1;
          controller.enqueue(piece);
        },
      },
      { highWaterMark: 0 },
    );

    const { headers } = await createRequest(shop, paid);
    const init = { method: "POST", body, headers, duplex: "half" };

    const { status } = await app.jobs.webhooks.stripe(
      new Request("http://localhost/webhooks", init),
    );

    expect(status).toBe(200);
  });

  test.each([
    ["a number that no JSON can say again", "1e999"],
    ["lists in lists in lists", `${"[".repeat(2_000)}${"]".repeat(2_000)}`],
  ])(
    "%s could never be stored, so they do not send it for days",
    async (_, value) => {
      const { app, notes } = createShop();
      const body = `{"id":"evt_1","type":"invoice.paid","data":{"object":${value}}}`;

      const { status } = await app.jobs.webhooks.stripe(
        await createRequest(shop, body),
      );

      expect(status).toBe(400);
      expect(notes).toMatchObject([{ reason: "unreadable" }]);
    },
  );

  test("one that says that it is too large is not read at all", async () => {
    const { app } = createShop({ largest: 10 });
    const request = post("{}", { "content-length": "11" });

    expect((await app.jobs.webhooks.stripe(request)).status).toBe(413);
    expect(request.bodyUsed).toBe(false);
  });

  test("one with exactly as many bytes as allowed is taken", async () => {
    const body = JSON.stringify(paid);
    const { app } = createShop({ largest: body.length });
    const { stripe: door } = app.jobs.webhooks;

    expect((await door(await createRequest(shop, body))).status).toBe(200);
    expect((await door(await createRequest(shop, `${body} `))).status).toBe(
      413,
    );
  });

  test("the limit counts bytes, and not letters", async () => {
    const { app } = createShop({ largest: 10 });
    const { status } = await app.jobs.webhooks.stripe(post("ääääää"));

    expect(status).toBe(413);
  });

  test("a million bytes are enough when nobody says otherwise", async () => {
    const { app } = createShop();
    const { stripe: door } = app.jobs.webhooks;

    expect((await door(post("x".repeat(1_000_000)))).status).toBe(401);
    expect((await door(post("x".repeat(1_000_001)))).status).toBe(413);
  });

  test("a body that is no text, and one that breaks off", async () => {
    const { app } = createShop();
    const { stripe: door } = app.jobs.webhooks;

    const broken = new ReadableStream({
      pull: (controller) => {
        controller.error(new Error("they hung up"));
      },
    });

    const init = { method: "POST", body: broken, duplex: "half" };
    const request = new Request("http://localhost/webhooks", init);

    expect((await door(post(new Uint8Array([0xff, 0xfe])))).status).toBe(400);
    expect((await door(request)).status).toBe(400);
  });

  test("the mark that some put before a text belongs to what is signed, and not to the JSON", async () => {
    const { app } = createShop();
    const request = await createRequest(shop, `\uFEFF${JSON.stringify(paid)}`);

    expect((await app.jobs.webhooks.stripe(request)).status).toBe(200);
  });
});

describe("a request that cannot be stored", () => {
  test("the database is away: they are told to try again, and you hear the reason", async () => {
    const notes: Note[] = [];
    const away = new Error("no database");

    const relay = new Relay({
      store: {
        ...memory(),
        add: async () => {
          throw away;
        },
      },
      jobs: {
        webhooks: dock(
          { stripe: shop },
          { onReceive: (note) => notes.push(note) },
        ),
      },
    });

    const answer = await relay.jobs.webhooks.stripe(
      await createRequest(shop, paid),
    );

    expect(answer.status).toBe(503);
    expect(await answer.json()).toEqual({ answer: "unavailable" });

    expect(notes).toEqual([
      { answer: "unavailable", sender: "stripe", error: away },
    ]);
  });

  test("somebody has read the body before: it says so, and they try again", async () => {
    const { app, notes } = createShop();
    const request = await createRequest(shop, paid);

    await request.text();

    expect((await app.jobs.webhooks.stripe(request)).status).toBe(503);

    const reasons = notes.flatMap((note) => {
      if (note.answer !== "unavailable") {
        return [];
      }

      return [toReason(note.error)];
    });

    expect(reasons.join()).toContain("before anything parses it");
  });

  test("a sender of your own that throws is no crash", async () => {
    const notes: Note[] = [];

    const clumsy = sender({
      proof: token({ header: "x-token" }),
      read: () => {
        throw new Error("not like this");
      },
      write: ({ data }) => ({ json: data }),
    })({ secrets, events: { any: invoice } });

    const relay = new Relay({
      store: memory(),
      jobs: {
        webhooks: dock({ clumsy }, { onReceive: (note) => notes.push(note) }),
      },
    });

    const { status } = await relay.jobs.webhooks.clumsy(
      await createRequest(clumsy, {}),
    );

    expect(status).toBe(503);
    expect(notes).toMatchObject([{ error: { message: "not like this" } }]);
  });
});

test("a time that is none is no reason to refuse the event", async () => {
  const vague = sender({
    proof: token({ header: "x-token" }),
    read: ({ json }) => [
      { id: "1", type: "any", at: new Date(Number.NaN), data: json },
    ],
    write: ({ data }) => ({ json: data }),
  })({ secrets, events: { any: invoice } });

  const relay = new Relay({
    store: memory(),
    jobs: { webhooks: dock({ vague }) },
  });

  const { status } = await relay.jobs.webhooks.vague(
    await createRequest(vague, {}),
  );

  expect(status).toBe(200);
});

describe("a listener", () => {
  test("one that throws is told to the console, and the webhook is stored", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const first = new Error("first");
    const second = new Error("second");

    const throwing = createShop({
      onReceive: () => {
        throw first;
      },
    });

    const rejecting = createShop({
      onReceive: async () => Promise.reject(second),
    });

    for (const { app } of [throwing, rejecting]) {
      const { status } = await app.jobs.webhooks.stripe(
        await createRequest(shop, paid),
      );

      expect(status).toBe(200);
    }

    // Nobody waits for a listener, so it may be heard after the answer.
    await vi.waitFor(() => {
      expect(log.mock.calls).toEqual([
        ["dock: onReceive failed.", first],
        ["dock: onReceive failed.", second],
      ]);
    });
  });

  test("without one, only what somebody has to do something about is told", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = memory();
    const isAway = { now: false };

    const relay = new Relay({
      store: {
        ...store,
        add: async (...given) => {
          if (isAway.now) {
            throw new Error("no database");
          }

          return store.add(...given);
        },
      },
      jobs: { webhooks: dock({ stripe: shop }) },
    });

    const { stripe: door } = relay.jobs.webhooks;

    await door(await createRequest(shop, paid));
    await door(await createRequest(shop, paid));
    await door(post("{}"));

    expect(error).not.toHaveBeenCalled();

    isAway.now = true;
    await door(await createRequest(shop, paid));

    expect(error.mock.calls).toEqual([
      [
        "dock: a webhook of stripe could not be stored, and they were told to send it again. Most do, but GitHub does not.",
        new Error("no database"),
      ],
    ]);

    expect(warn).not.toHaveBeenCalled();
  });
});

test("without a listener, what your side refuses is told to the console once an hour", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });

  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  const relay = new Relay({
    store: memory(),
    jobs: { webhooks: dock({ stripe: shop }, { largest: 100 }) },
  });

  const { stripe: door } = relay.jobs.webhooks;
  const { headers } = await createRequest(shop, paid);

  const knock = async () => {
    await door(await createRequest(shop, "no json"));
    await door(post("x".repeat(101)));
    await door(post("{}", headers));
    // Whoever finds your address by chance sends no signature.
    await door(post("{}"));
  };

  await knock();
  await knock();

  expect(warn.mock.calls.flat()).toEqual([
    "dock: a webhook of stripe was refused: unreadable. It is no JSON, none that a database takes, or none of their events stands in it. The next one is told in an hour.",
    "dock: a webhook of stripe was refused: too large. If it is one of theirs, give `dock` a bigger `largest`. The next one is told in an hour.",
    "dock: a webhook of stripe was refused: wrong signature. It is not from them, or the secret is not the one of this address, or something in front of Dock has changed the body, such as a body parser. Where you gave an `address` too, look at it letter by letter. The next one is told in an hour.",
  ]);

  vi.setSystemTime(Date.now() + 61 * 60_000);
  await door(post("x".repeat(101)));
  vi.useRealTimers();

  expect(warn).toHaveBeenCalledTimes(4);
});

test("a signed one without an event is refused, because they may write it in a new way", async () => {
  const mine = acme({ secrets, events: { refund: z.unknown() } });
  const notes: Note[] = [];

  const relay = new Relay({
    store: memory(),
    jobs: {
      webhooks: dock({ acme: mine }, { onReceive: (note) => notes.push(note) }),
    },
  });

  // They wrote `kind` until today.
  const request = await createRequest(mine, { id: "r_1", type: "refund" });
  const answer = await relay.jobs.webhooks.acme(request);

  expect(answer.status).toBe(400);

  expect(await answer.json()).toEqual({
    answer: "refused",
    reason: "unreadable",
  });

  expect(notes).toEqual([
    { answer: "refused", sender: "acme", reason: "unreadable" },
  ]);
});

describe("what cannot work is told at the start", () => {
  test.each([
    [() => dock({ stripe: stripe({ secrets: [] }) }), "stripe has no secret"],
    [
      () => dock({ stripe: stripe({ secrets: ["a-long-secret", ""] }) }),
      "secret 2 of stripe is empty or too short: 8 bytes are the least",
    ],
    [
      // An environment without it.
      () => dock({ stripe: callUntyped(stripe, { secrets: [undefined] }) }),
      "secret 1 of stripe is missing",
    ],
    [
      () => callUntyped(dock, { again: stripe({ secrets }) }),
      '"again" is a call of its own',
    ],
    [
      () => callUntyped(dock, { dismiss: stripe({ secrets }) }),
      '"dismiss" is a call of its own',
    ],
    [
      () => dock({ "a:b": stripe({ secrets }) }),
      '"a:b" is no name for a sender',
    ],
    [
      () => {
        const anything = follow({
          on: ["*"],
          data: z.unknown(),
          id: () => null,
        });

        return dock({ acme: acme({ secrets, follow: { "a.b": anything } }) });
      },
      '"a.b" is no name for a topic',
    ],
    [
      () => {
        const nothing = follow({ on: [], data: z.unknown(), id: () => null });

        return dock({ acme: acme({ secrets, follow: { nothing } }) });
      },
      "nothing of acme follows no event",
    ],
    [
      () => {
        const middle = follow({
          on: ["orders/*/paid"],
          data: z.unknown(),
          id: () => null,
        });

        return dock({ shopify: shopify({ secrets, follow: { middle } }) });
      },
      'middle of shopify follows "orders/*/paid", and a star may only stand at the end',
    ],
    [
      () => {
        const { events, ...rest } = shop;

        return dock({
          stripe: { ...rest, events: { ...events, missed: invoice } },
        });
      },
      'the handlers of stripe have a place "missed" already',
    ],
    [
      () =>
        dock({
          shopify: shopify({ secrets, events: { "orders/*": invoice } }),
        }),
      '"orders/*" stands in the events of shopify, and a star is only for those whom you follow',
    ],
    [
      () => dock({ stripe: shop }, { keep: "99999d" }),
      '"99999d" is longer than a hundred years',
    ],
    [
      () => callUntyped(dock, { stripe: shop }, { keep: "2 weeks" }),
      '"2 weeks" is not a duration',
    ],
    [
      () => dock({ stripe: shop }, { keep: "12h", again: "1h" }),
      "`keep` is 12h, and senders try for days",
    ],
    [
      () => dock({ stripe: shop }, { keep: "9d", again: "5d" }),
      "`keep` is 9d, and `again` is 5d",
    ],
    [
      () => dock({ stripe: shop }, { largest: Number.NaN }),
      "`largest` is NaN, and has to be a number of bytes",
    ],
    [
      () => dock({ stripe: shop }, { largest: 0 }),
      "`largest` is 0, and has to be a number of bytes",
    ],
    [
      () => dock({ stripe: shop }, { largest: 1.5 }),
      "`largest` is 1.5, and has to be a number of bytes",
    ],
  ])("%#", (create, message) => {
    expect(create).toThrow(message);
  });

  test("and what works is taken, with whatever wait before the first try", () => {
    expect(() =>
      dock(
        { stripe: shop },
        { retry: { first: "15m" }, keep: "10d", again: "5d" },
      ),
    ).not.toThrow();

    // Who has no list is not asked for lost events, so nothing old is found again.
    expect(() =>
      dock({ acme: acme({ secrets }) }, { keep: "1d", again: "30d" }),
    ).not.toThrow();
  });

  test("no message ever says a secret", () => {
    expect(() => dock({ stripe: stripe({ secrets: ["hush"] }) })).toThrow(
      expect.not.stringContaining("hush"),
    );
  });

  test("a missing handler, before the worker starts", () => {
    const relay = new Relay({
      store: memory(),
      jobs: { webhooks: dock({ stripe: shop }) },
    });

    const work = async () => {};

    const start = (handlers: object) => () =>
      callUntyped(relay.worker, { webhooks: { stripe: handlers } });

    expect(start({ "invoice.paid": work })).toThrow(
      "nobody does stripe.missed. Give the worker a handler for it.",
    );

    expect(start({ missed: null })).toThrow(
      "nobody does stripe.invoice.paid. Give the worker a handler for it.",
    );
  });
});
