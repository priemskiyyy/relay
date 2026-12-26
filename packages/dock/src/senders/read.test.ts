import { createHmac } from "node:crypto";
import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { github } from "src/senders/github";
import { linear } from "src/senders/linear";
import { shopify } from "src/senders/shopify";
import { slack } from "src/senders/slack";
import { standard } from "src/senders/standard";
import { stripe } from "src/senders/stripe";
import { telegram } from "src/senders/telegram";
import { twilio } from "src/senders/twilio";
import { whatsapp } from "src/senders/whatsapp";
import type { Note } from "src/types/Note";
import type { Sender } from "src/types/Sender";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { createRequest } from "src/utils/createRequest.fixture";
import { dock } from "src/utils/dock";
import { describe, expect, test } from "vitest";
import { z } from "zod";

const secrets = ["a-long-secret"];
const anything = z.unknown();

/** An app that wants opened issues. */
const startHub = () => {
  const notes: Note[] = [];
  const mine = github({ secrets, events: { "issues.opened": anything } });

  const relay = new Relay({
    store: memory(),
    jobs: {
      webhooks: dock(
        { github: mine },
        { onReceive: (note) => notes.push(note) },
      ),
    },
  });

  return { mine, notes, door: relay.jobs.webhooks.github };
};

const read = ({ spec }: Sender, json: unknown, headers: HeadersInit = {}) =>
  spec.read({ json, headers: new Headers(headers) });

describe("Stripe", () => {
  test("a thin event says what it is about", () => {
    const about = { id: "sub_1", type: "subscription" };

    const json = {
      id: "evt_1",
      type: "v1.billing.meter.no_meter_found",
      created: "2026-01-01T00:00:00Z",
      related_object: about,
      data: {},
    };

    expect(read(stripe({ secrets }), json)).toEqual([
      {
        id: "evt_1",
        type: "v1.billing.meter.no_meter_found",
        at: new Date("2026-01-01T00:00:00Z"),
        data: about,
        envelope: {
          id: "evt_1",
          type: "v1.billing.meter.no_meter_found",
          created: "2026-01-01T00:00:00Z",
          data: {},
        },
      },
    ]);
  });

  test("the usual kind has it all", () => {
    const json = {
      id: "evt_2",
      type: "invoice.paid",
      created: 1_735_000_000,
      account: "acct_1",
      data: { object: { id: "in_1" }, previous_attributes: { total: 4 } },
    };

    expect(read(stripe({ secrets }), json)).toEqual([
      {
        id: "evt_2",
        type: "invoice.paid",
        at: new Date(1_735_000_000_000),
        data: { id: "in_1" },
        envelope: {
          id: "evt_2",
          type: "invoice.paid",
          created: 1_735_000_000,
          account: "acct_1",
          data: { previous_attributes: { total: 4 } },
        },
      },
    ]);
  });
});

describe("what stands around an event", () => {
  test("Slack says which workspace it is, and its old secret belongs into no table", () => {
    const event = { type: "app_mention", text: "hi" };

    const json = {
      type: "event_callback",
      token: "an-old-secret",
      team_id: "T1",
      event_id: "Ev1",
      event,
    };

    const [heard] = read(slack({ secrets }), json);

    expect(heard?.data).toEqual(event);
    expect(heard?.envelope).toEqual({
      type: "event_callback",
      team_id: "T1",
      event_id: "Ev1",
    });
  });

  test("Shopify says in its headers which shop it is, and the signature belongs into no table", () => {
    const headers = {
      "content-type": "application/json",
      "x-shopify-topic": "orders/create",
      "x-shopify-shop-domain": "ada.myshopify.com",
      "x-shopify-hmac-sha256": "c2lnbmF0dXJl",
    };

    const [heard] = read(shopify({ secrets }), { id: 1 }, headers);

    expect(heard?.envelope).toEqual({
      "x-shopify-topic": "orders/create",
      "x-shopify-shop-domain": "ada.myshopify.com",
    });
  });

  test("WhatsApp says for each account what happened there", () => {
    const change = (id: string) => ({
      field: "messages",
      value: { messages: [{ id, type: "text" }] },
    });

    const json = {
      entry: [
        { id: "waba_1", changes: [change("m1"), change("m2")] },
        { id: "waba_2", time: 7, changes: [change("m3")] },
      ],
    };

    const mine = whatsapp({ secrets, verifyToken: "word" });

    expect(
      read(mine, json).map(({ id, envelope }) => ({ id, envelope })),
    ).toEqual([
      { id: "m1", envelope: { id: "waba_1" } },
      { id: "m2", envelope: { id: "waba_1" } },
      { id: "m3", envelope: { id: "waba_2", time: 7 } },
    ]);
  });

  test("GitHub, Linear and Telegram say everything in the data", () => {
    const headers = { "x-github-event": "push" };
    const issue = { type: "Issue", action: "create" };

    const all = [
      read(github({ secrets }), {}, headers),
      read(linear({ secrets }), issue),
      read(telegram({ secrets }), { update_id: 1, message: {} }),
    ].flat();

    expect(all).toHaveLength(3);

    for (const heard of all) {
      expect(heard).not.toHaveProperty("envelope");
    }
  });
});

test("GitHub: the kind stands in a header, and the action in the body", () => {
  const mine = github({ secrets });
  const opened = { "x-github-event": "issues", "x-github-delivery": "d_1" };

  expect(read(mine, { action: "opened" }, opened)).toMatchObject([
    { id: null, type: "issues.opened" },
  ]);

  expect(read(mine, {}, { "x-github-event": "push" })).toMatchObject([
    { id: null, type: "push" },
  ]);
});

test("GitHub: a word that the caller has thought up is no part of the type", () => {
  const headers = { "x-github-event": "repository_dispatch" };

  expect(
    read(github({ secrets }), { action: "on-demand-test" }, headers),
  ).toMatchObject([
    { type: "repository_dispatch", data: { action: "on-demand-test" } },
  ]);
});

test("GitHub: an address that was made with their API gets the JSON in a form", async () => {
  const { door, notes, mine } = startHub();
  const json = { action: "opened", issue: { title: "a + b = ü & more" } };

  const headers = {
    "x-github-event": "issues",
    "content-type": "application/x-www-form-urlencoded",
  };

  const form = `${new URLSearchParams({ payload: JSON.stringify(json) })}`;
  const answer = await door(await createRequest(mine, form, { headers }));

  expect(answer.status).toBe(200);
  expect(notes).toMatchObject([{ answer: "queued" }]);

  const empty = await door(await createRequest(mine, "other=1", { headers }));

  expect(empty.status).toBe(400);
});

test("GitHub: a push with thousands of commits is not too large", async () => {
  const { door, mine } = startHub();
  const json = { action: "opened", text: "x".repeat(2_000_000) };
  const headers = { "x-github-event": "issues" };

  expect(
    (await door(await createRequest(mine, json, { headers }))).status,
  ).toBe(200);
});

test("Shopify: two events with the same body are two, and one that comes again is one", async () => {
  const notes: Note[] = [];

  const mine = shopify({
    secrets,
    events: { "orders/create": anything, "orders/updated": anything },
  });

  const relay = new Relay({
    store: memory(),
    jobs: {
      webhooks: dock(
        { shopify: mine },
        { onReceive: (note) => notes.push(note) },
      ),
    },
  });

  for (const topic of ["orders/create", "orders/updated", "orders/create"]) {
    const headers = { "x-shopify-topic": topic };

    await relay.jobs.webhooks.shopify(
      await createRequest(mine, { id: 7 }, { headers }),
    );
  }

  expect(notes.map(({ answer }) => answer)).toEqual([
    "queued",
    "queued",
    "duplicate",
  ]);
});

describe("Slack", () => {
  const mine = slack({ secrets });

  test("asks first whether the address is yours, and only Slack gets the answer", async () => {
    const relay = new Relay({
      store: memory(),
      jobs: { webhooks: dock({ slack: mine }) },
    });

    const { slack: door } = relay.jobs.webhooks;
    const question = { type: "url_verification", challenge: "abc" };
    const answer = await door(await createRequest(mine, question));

    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ challenge: "abc" });

    const stranger = new Request("http://localhost/", {
      method: "POST",
      body: JSON.stringify(question),
    });

    expect((await door(stranger)).status).toBe(401);
  });

  test("tells that it holds events back in a form of its own, and its token goes nowhere", () => {
    const json = {
      token: "an-old-secret",
      type: "app_rate_limited",
      team_id: "T1",
      minute_rate_limited: 1_518_467_820,
    };

    const { token: _, ...rest } = json;

    expect(read(mine, json)).toEqual([
      {
        id: null,
        type: "app_rate_limited",
        at: null,
        data: rest,
        envelope: rest,
      },
    ]);

    // One that lost its wrapping on the way to a file is not whole.
    const [lost] = read(mine, { type: "app_mention", text: "hi" });

    expect(lost).toMatchObject({ data: { text: "hi" } });
    expect(lost).not.toHaveProperty("envelope");

    // A test sends it in the same way.
    const { json: written } = mine.spec.write({
      id: "1",
      type: "app_rate_limited",
      at: new Date(),
      data: { minute_rate_limited: 7 },
      envelope: { team_id: "T1" },
    });

    expect(written).toEqual({
      type: "app_rate_limited",
      team_id: "T1",
      minute_rate_limited: 7,
      event_id: "1",
    });
  });
});

test("Telegram: a number is an id, too", () => {
  const json = {
    update_id: 10_000,
    message: { date: 1_441_645_532, text: "hi" },
  };

  expect(read(telegram({ secrets }), json)).toEqual([
    {
      id: "10000",
      type: "message",
      at: new Date(1_441_645_532_000),
      data: json.message,
    },
  ]);
});

describe("Twilio", () => {
  const delivered = "com.twilio.messaging.message.delivered";

  const mine = twilio({
    secrets,
    address: "https://shop.com/webhooks/twilio",
    events: { [delivered]: anything },
  });

  const event = {
    specversion: "1.0",
    type: delivered,
    source: "/2010-04-01/Accounts/AC1/Messages/SM1.json",
    id: "EZ1",
    time: "2026-01-01T00:00:00.000Z",
    data: { messageSid: "SM1", messageStatus: "DELIVERED" },
  };

  test("puts many events into one request, and each is an event of its own", () => {
    const { data, ...envelope } = event;
    const at = new Date("2026-01-01T00:00:00Z");

    const one = { id: "EZ1", type: delivered, at, data, envelope };

    const second = {
      ...one,
      id: "EZ2",
      envelope: { ...envelope, id: "EZ2" },
    };

    expect(read(mine, [event, { ...event, id: "EZ2" }])).toEqual([one, second]);
    expect(read(mine, event)).toEqual([one]);
  });

  test("may send many events at once, because what is refused never comes again", async () => {
    const { jobs } = new Relay({
      store: memory(),
      jobs: { webhooks: dock({ twilio: mine }) },
    });

    const data = { ...event.data, messageBody: "x".repeat(1_000) };

    const many = Array.from({ length: 1_000 }, (_, at) => ({
      ...event,
      id: `EZ${at}`,
      data,
    }));

    const request = await createRequest(mine, many);

    expect((await request.clone().text()).length).toBeGreaterThan(1_000_000);
    expect((await jobs.webhooks.twilio(request)).status).toBe(200);
  });

  test("comes through a proxy, is stored once, and its form for a StatusCallback is refused", async () => {
    const notes: Note[] = [];

    const relay = new Relay({
      store: memory(),
      jobs: {
        webhooks: dock(
          { twilio: mine },
          { onReceive: (note) => notes.push(note) },
        ),
      },
    });

    const { twilio: door } = relay.jobs.webhooks;
    const request = await createRequest(mine, [event]);

    expect((await door(request.clone())).status).toBe(200);
    expect((await door(request)).status).toBe(200);

    const body = "MessageSid=SM1&MessageStatus=delivered";
    const type = "application/x-www-form-urlencoded";

    // Signed as they sign a form: the address, and then each field with its value.
    const signature = createHmac("sha1", "a-long-secret")
      .update(
        "https://shop.com/webhooks/twilioMessageSidSM1MessageStatusdelivered",
      )
      .digest("base64");

    const form = new Request("http://localhost/webhooks", {
      method: "POST",
      body,
      headers: { "content-type": type, "x-twilio-signature": signature },
    });

    expect((await door(form)).status).toBe(401);

    expect(notes.map(({ answer }) => answer)).toEqual([
      "queued",
      "duplicate",
      "refused",
    ]);
  });
});

describe("WhatsApp", () => {
  const mine = whatsapp({ secrets, verifyToken: "word" });

  test("many messages in one request, and a message that was sent, delivered and read", () => {
    const status = (name: string) => ({
      id: "wamid.2",
      status: name,
      timestamp: "1735000000",
    });

    const change = (value: object) => ({
      field: "messages",
      value: { metadata: { phone_number_id: "9" }, ...value },
    });

    const message = {
      id: "wamid.1",
      type: "text",
      timestamp: "1735000000",
      text: { body: "hi" },
    };

    const heard = read(mine, {
      entry: [
        {
          changes: [
            change({ messages: [message] }),
            change({ statuses: [status("sent"), status("delivered")] }),
          ],
        },
        { changes: [{ field: "account_update", value: { event: "x" } }] },
      ],
    });

    expect(heard.map(({ id, type }) => [id, type])).toEqual([
      ["wamid.1", "message.text"],
      ["wamid.2:status.sent", "status.sent"],
      ["wamid.2:status.delivered", "status.delivered"],
      [null, "account_update"],
    ]);

    expect(heard[0]).toMatchObject({
      at: new Date(1_735_000_000_000),
      data: { phone: "9", text: { body: "hi" } },
    });
  });

  describe("asks with GET first", () => {
    const relay = new Relay({
      store: memory(),
      jobs: { webhooks: dock({ whatsapp: mine }) },
    });

    const ask = (query: string) =>
      relay.jobs.webhooks.whatsapp(
        new Request(`http://localhost/webhooks?${query}`),
      );

    test("and hears its own word back when yours is right", async () => {
      const answer = await ask(
        "hub.mode=subscribe&hub.verify_token=word&hub.challenge=42",
      );

      expect(answer.status).toBe(200);
      expect(await answer.text()).toBe("42");
      expect(answer.headers.get("content-type")).toContain("text/plain");
    });

    test.each([
      ["hub.mode=subscribe&hub.verify_token=other&hub.challenge=42", 403],
      ["hub.mode=subscribe&hub.challenge=42", 403],
      ["hub.challenge=42", 405],
      ["", 405],
    ])("%s is answered with %i", async (query, status) => {
      expect((await ask(query)).status).toBe(status);
    });
  });
});

test("WhatsApp: a token that is missing here is told at the start", () => {
  for (const verifyToken of ["", " \n", undefined]) {
    expect(() => callUntyped(whatsapp, { secrets, verifyToken })).toThrow(
      "`verifyToken` of WhatsApp is missing",
    );
  }
});

test("WhatsApp: a line break behind the token is no part of it", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: {
      webhooks: dock({
        whatsapp: whatsapp({ secrets, verifyToken: "word\n" }),
      }),
    },
  });

  const { status } = await relay.jobs.webhooks.whatsapp(
    new Request(
      "http://localhost/webhooks?hub.mode=subscribe&hub.verify_token=word",
    ),
  );

  expect(status).toBe(200);
});

test("Standard Webhooks: a webhook asks nothing, and is stored", async () => {
  const mine = standard({
    secrets: ["whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"],
    events: { "user.created": anything },
  });

  const relay = new Relay({
    store: memory(),
    jobs: { webhooks: dock({ standard: mine }) },
  });

  const { json, headers = {} } = mine.spec.write({
    id: "msg_1",
    type: "user.created",
    at: new Date(),
    data: {},
  });

  const answer = await relay.jobs.webhooks.standard(
    await createRequest(mine, json, { headers }),
  );

  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({ answer: "queued" });
});

test("Standard Webhooks: whether the address is yours is answered, signed or not, whatever the body is", async () => {
  const mine = standard({
    secrets: ["whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"],
  });

  const relay = new Relay({
    store: memory(),
    jobs: { webhooks: dock({ standard: mine }) },
  });

  const { status, headers } = await relay.jobs.webhooks.standard(
    new Request("http://localhost/", {
      method: "POST",
      body: "",
      headers: { "webhook-challenge": "any" },
    }),
  );

  expect(status).toBe(204);
  expect(headers.get("webhook-challenge-response")).toMatch(/^v1,/);
});

test("Standard Webhooks: each sender writes in its own way when it happened", () => {
  const sender = standard({ secrets: ["whsec_a2V5LWtleS1rZXk="] });
  const then = new Date("2026-01-01T09:00:00.000Z");

  const readTime = (fields: object) =>
    read(sender, { type: "email.bounced", ...fields })[0]?.at;

  // The standard, Clerk, a sender that counts seconds, and Resend.
  expect(readTime({ timestamp: then.toISOString() })).toEqual(then);
  expect(readTime({ timestamp: then.getTime() })).toEqual(then);
  expect(readTime({ timestamp: then.getTime() / 1_000 })).toEqual(then);
  expect(readTime({ created_at: then.toISOString() })).toEqual(then);

  for (const fields of [{}, { timestamp: "today" }, { timestamp: null }]) {
    expect(readTime(fields)).toBeNull();
  }
});

test("whoever does not greet takes only POST", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { webhooks: dock({ stripe: stripe({ secrets }) }) },
  });

  for (const method of ["GET", "PUT", "DELETE", "HEAD"]) {
    const answer = await relay.jobs.webhooks.stripe(
      new Request("http://localhost/", { method }),
    );

    expect(answer.status).toBe(405);
    expect(answer.headers.get("allow")).toBe("POST");
  }
});

test("many events in one request are stored together, and each has its own note", async () => {
  const notes: Note[] = [];

  const mine = whatsapp({
    secrets,
    verifyToken: "word",
    events: { "message.text": anything },
  });

  const relay = new Relay({
    store: memory(),
    jobs: {
      webhooks: dock(
        { whatsapp: mine },
        { onReceive: (note) => notes.push(note) },
      ),
    },
  });

  const write = (messages: object[]) => ({
    entry: [{ changes: [{ field: "messages", value: { messages } }] }],
  });

  const { whatsapp: door } = relay.jobs.webhooks;
  const text = (id: string) => ({ id, type: "text", timestamp: "1735000000" });
  const image = { id: "w_2", type: "image", timestamp: "1735000000" };

  await door(await createRequest(mine, write([text("w_1")])));

  const answer = await door(
    await createRequest(mine, write([text("w_1"), image, text("w_3")])),
  );

  expect(await answer.json()).toEqual({ answer: "queued" });

  expect(
    notes.flatMap((note) => {
      if (note.answer === "refused" || note.answer === "unavailable") {
        return [];
      }

      return [[note.event.id, note.answer]];
    }),
  ).toEqual([
    ["w_1", "queued"],
    ["w_1", "duplicate"],
    ["w_2", "ignored"],
    ["w_3", "queued"],
  ]);
});

test("an empty header says nothing", () => {
  const issue = { type: "Issue", action: "create" };

  expect(read(github({ secrets }), {}, { "x-github-event": "" })).toEqual([]);
  expect(read(shopify({ secrets }), {}, { "x-shopify-topic": "" })).toEqual([]);

  expect(
    read(linear({ secrets }), issue, { "linear-delivery": "" }),
  ).toMatchObject([{ id: null }]);
});
