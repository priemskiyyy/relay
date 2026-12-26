import { basic, dock, pick, sender, toText } from "@priemskiyyy/dock";
import { twilio } from "@priemskiyyy/dock/twilio";
import { whatsapp } from "@priemskiyyy/dock/whatsapp";
import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { createShop } from "src/hooks/shop.fixture";
import { createTerminal } from "src/utils/internal/createTerminal";
import { runCli } from "src/utils/runCli";
import { describe, expect, test } from "vitest";
import { z } from "zod";

const paid = JSON.stringify({ customer: "cus_1", total: 5 });
const args = ["hooks", "send", "stripe", "invoice.paid", "-"];

test("sends a signed event, and says what became of it", async () => {
  const { run, asked } = createShop({ input: paid });

  expect(await run(...args, "--id", "evt_1")).toEqual({
    code: 0,
    isOk: true,
    output: "stripe invoice.paid evt_1: 200 queued",
  });

  expect((await run(...args, "--id", "evt_1")).output).toContain("duplicate");
  expect(asked[0]).toBe("http://localhost:3000/webhooks/stripe");
});

test("takes a whole event too, as Stripe writes it, and gives it an id of its own", async () => {
  const input = JSON.stringify({
    id: "evt_real",
    type: "invoice.paid",
    data: { object: { customer: "cus_1", total: 5 } },
  });

  const { isOk, output } = await createShop({ input }).run(...args);

  expect(isOk).toBe(true);
  expect(output).not.toContain("evt_real");
});

test("signs the public address of a sender that wants it, and sends nothing there", async () => {
  const type = "com.twilio.messaging.message.delivered";

  const mine = twilio({
    secrets: ["a-long-secret"],
    // Theirs is the public one, and no made up event goes there.
    address: "https://shop.com/webhooks/twilio",
    events: { [type]: z.object({ messageSid: z.string() }) },
  });

  const relay = new Relay({
    store: memory(),
    jobs: { webhooks: dock({ twilio: mine }) },
  });

  const asked: string[] = [];

  const terminal = {
    ...createTerminal("/nowhere", () => {}),
    load: async () => ({ relay }),
    read: async () => '{"messageSid":"SM1"}',
    fetch: async (url: string, init: RequestInit) => {
      asked.push(url);

      return relay.jobs.webhooks.twilio(new Request(url, init));
    },
  };

  const to = ["--to", "http://localhost:3000/webhooks/twilio"];

  expect(
    await runCli(["hooks", "send", "twilio", type, "-", ...to], terminal),
  ).toBe(0);

  expect(asked).toEqual(["http://localhost:3000/webhooks/twilio"]);
});

test("says of what kind the body is only once, also when the sender says it", async () => {
  const acme = sender({
    proof: basic(),
    read: (json) => [
      {
        id: toText(pick(json, "id")),
        type: "order.paid",
        at: null,
        data: json,
      },
    ],
    write: ({ id }) => ({
      json: { id },
      headers: { "Content-Type": "application/cloudevents+json" },
    }),
  });

  const relay = new Relay({
    store: memory(),
    jobs: {
      webhooks: dock({
        acme: acme({
          secrets: ["user:password"],
          events: { "order.paid": z.object({ id: z.string() }) },
        }),
      }),
    },
  });

  const kinds: (string | null)[] = [];

  const terminal = {
    ...createTerminal("/nowhere", () => {}),
    load: async () => ({ relay }),
    read: async () => "{}",
    fetch: async (url: string, init: RequestInit) => {
      const request = new Request(url, init);

      kinds.push(request.headers.get("content-type"));

      return relay.jobs.webhooks.acme(request);
    },
  };

  const to = ["--to", "http://localhost:3000/webhooks/acme"];

  await runCli(["hooks", "send", "acme", "order.paid", "-", ...to], terminal);
  expect(kinds).toEqual(["application/cloudevents+json"]);
});

test("says when your schema does not take it", async () => {
  const input = JSON.stringify({ customer: "cus_1", total: "5" });
  const { isOk, output } = await createShop({ input }).run(...args);

  expect(isOk).toBe(false);
  expect(output).toContain("200 queued");
  expect(output).toContain("total: ");
});

test("knows what your server reads, also what stands in the type alone", async () => {
  const { run } = createShop({ input: "{}" });

  // The schema of the shop wants the action.
  expect(
    (await run("hooks", "send", "github", "issues.opened", "-")).code,
  ).toBe(0);
});

test("says when those whom you follow are not in it", async () => {
  const input = JSON.stringify({ custommer: "cus_1" });
  const { run } = createShop({ input });

  const { code, output } = await run(
    ...["hooks", "send", "stripe", "customer.subscription.updated", "-"],
  );

  expect(code).toBe(1);
  expect(output).toContain("200 queued");
  expect(output).toContain("so the job fails: customer: ");

  // Nobody wants to know what stands around it, so there is nothing to say about that.
  expect(output).not.toContain("--envelope");
});

describe("what stands around an event", () => {
  const mention = {
    type: "event_callback",
    team_id: "T1",
    event_id: "Ev1",
    event: { type: "app_mention", text: "hi", channel: "C1" },
  };

  const sendSlack = async (type: string, json: object) => {
    const { run } = createShop({ input: JSON.stringify(json) });

    return run("hooks", "send", "slack", type, "-");
  };

  test("comes along with a whole event, as the server reads it", async () => {
    expect(await sendSlack("app_mention", mention)).toMatchObject({ code: 0 });

    const bodies: unknown[] = [];

    const { run } = createShop({
      input: JSON.stringify(mention),
      answer: async (request) => {
        bodies.push(await request.json());

        return Response.json({ answer: "queued" });
      },
    });

    await run("hooks", "send", "slack", "app_mention", "-", "--id", "Ev2");

    // All of it goes there, with the id of this one.
    expect(bodies).toMatchObject([{ ...mention, event_id: "Ev2" }]);
  });

  test("and when it is not in the file, you hear what to do", async () => {
    const { code, output } = await sendSlack("app_mention", mention.event);

    expect(code).toBe(1);
    expect(output).toContain("200 queued");
    expect(output).toContain("so the job fails: envelope.team_id: ");
    expect(output).toContain(
      "Nothing stands around it in the file. Give the whole event, as slack writes it, or write what stands around it into another file: --envelope <file>",
    );
  });

  test("a file of its own says it, for a sender who writes it into headers", async () => {
    const { run } = createShop({
      input: JSON.stringify({ id: 1 }),
      files: {
        "shop.json": JSON.stringify({
          "x-shopify-shop-domain": "ada.myshopify.com",
        }),
      },
    });

    const words = ["hooks", "send", "shopify", "orders/create", "-"];

    expect(await run(...words, "--envelope", "shop.json")).toMatchObject({
      code: 0,
    });

    const { code, output } = await run(...words);

    expect(code).toBe(1);
    expect(output).toContain("--envelope <file>");
  });

  test("a file that says nothing about it is told, and nothing is sent", async () => {
    const { run } = createShop({
      input: JSON.stringify(mention.event),
      files: {
        "text.json": JSON.stringify("T1"),
        "team.json": JSON.stringify({ team_id: "T1" }),
      },
      answer: async () => {
        throw new Error("Nobody may ask");
      },
    });

    const slack = await run(
      ...["hooks", "send", "slack", "app_mention", "-"],
      ...["--envelope", "text.json"],
    );

    expect(slack.code).toBe(2);
    expect(slack.output).toContain(
      "there is no object in text.json, and only that has fields.",
    );

    const github = await run(
      ...["hooks", "send", "github", "issues.opened", "-"],
      ...["--envelope", "team.json"],
    );

    expect(github.code).toBe(2);
    expect(github.output).toContain(
      "this sender says nothing around its events",
    );
  });

  test("a storm takes the same file", async () => {
    const bodies: unknown[] = [];

    const { run } = createShop({
      input: JSON.stringify(mention.event),
      files: { "team.json": JSON.stringify({ team_id: "T7" }) },
      answer: async (request) => {
        bodies.push(await request.json());

        return Response.json({ answer: "ignored" });
      },
    });

    await run(
      ...["hooks", "storm", "slack", "app_mention", "-"],
      ...["--envelope", "team.json"],
    );

    expect(bodies).toMatchObject([{ team_id: "T7", event: mention.event }]);
  });

  test("what is wrong with the data alone needs no such file", async () => {
    const { code, output } = await sendSlack("app_mention", {
      ...mention,
      event: { ...mention.event, text: 7 },
    });

    expect(code).toBe(1);
    expect(output).toContain("text: ");
    expect(output).not.toContain("--envelope");
  });

  test("or when it has something else there", async () => {
    const { code, output } = await sendSlack("app_mention", {
      ...mention,
      team_id: 7,
    });

    expect(code).toBe(1);
    expect(output).toContain("so the job fails: envelope.team_id: ");
    expect(output).not.toContain("Nothing stands around it");
  });

  test("whom you follow may stand there, too", async () => {
    const event = { type: "message", channel: "C1" };

    expect(await sendSlack("message", { ...mention, event })).toMatchObject({
      code: 0,
    });

    const { code, output } = await sendSlack("message", event);

    expect(code).toBe(1);
    expect(output).toContain("envelope.team_id: ");
  });
});

test("an event with nothing in its data stays one event", async () => {
  const bodies: unknown[] = [];
  const input = JSON.stringify({ type: "user.ping", data: null });

  const { run } = createShop({
    input,
    answer: async (request) => {
      bodies.push(await request.json());

      return Response.json({ answer: "ignored" });
    },
  });

  await run("hooks", "send", "clerk", "user.ping", "-");

  expect(bodies).toMatchObject([{ type: "user.ping", data: null }]);
});

test("another secret", async () => {
  const { run } = createShop({ input: paid, secret: "another-secret" });
  const { isOk, output } = await run(...args);

  expect(isOk).toBe(false);
  expect(output).toContain("401 refused (wrong signature)");
  expect(output).toContain("before any body parser");
});

test("nobody listens", async () => {
  const { run } = createShop({ input: "{}" });
  const { isOk, output } = await run("hooks", "send", "stripe", "plan.x", "-");

  expect(isOk).toBe(false);
  expect(output).toContain(
    "Nobody listens to plan.x. Of stripe you take: invoice.paid, customer.subscription.*. ",
  );
});

test("a server without this route", async () => {
  const { run } = createShop({
    input: paid,
    answer: async () => new Response("Not here", { status: 404 }),
  });

  const { isOk, output } = await run(...args);

  expect(isOk).toBe(false);

  expect(output).toContain(
    'app.post("/webhooks/stripe", ({ req }) => jobs.webhooks.stripe(req.raw))',
  );
});

test("no server at all, and what `fetch` hides behind its error", async () => {
  const cause = new Error("connect ECONNREFUSED 127.0.0.1:3000");

  const { run } = createShop({
    input: paid,
    answer: async () => {
      throw new TypeError("fetch failed", { cause });
    },
  });

  const { isOk, output } = await run(...args);

  expect(isOk).toBe(false);
  expect(output).toMatch(/invoice\.paid \S+: no answer$/m);

  expect(output).toContain(
    "Nobody answers at http://localhost:3000/webhooks/stripe, so look whether your server runs there: fetch failed: connect ECONNREFUSED 127.0.0.1:3000",
  );
});

test.each([
  "https://shop.example/webhooks/stripe",
  "http://localhost.shop.example/webhooks",
  "http://127.0.0.1.shop.example/webhooks",
  "http://localhost@shop.example/webhooks",
  "http://192.168.0.4/webhooks",
  "http://[::2]/webhooks",
  "http://notlocalhost/webhooks",
])("never to %s", async (to) => {
  const { run, asked } = createShop({ input: paid });
  const { isOk, output } = await run(...args, "--to", to);

  expect(isOk).toBe(false);
  expect(output).toContain("is not this machine");
  expect(asked).toEqual([]);
});

test.each([
  "http://127.0.0.1:3000/a",
  "http://127.1:3000/a",
  "http://[::1]:3000/a",
  "http://0.0.0.0:3000/a",
  "https://LOCALHOST/a",
  "http://shop.localhost/a",
])("%s is this machine", async (to) => {
  const { run } = createShop({ input: paid });

  expect((await run(...args, "--to", to)).isOk).toBe(true);
});

test("never follows a redirect, because it may lead to another machine", async () => {
  const seen: string[] = [];

  const { run } = createShop({
    input: paid,
    answer: async ({ redirect }) => {
      seen.push(redirect);

      return new Response(null, { status: 307 });
    },
  });

  expect((await run(...args)).isOk).toBe(false);
  expect(seen).toEqual(["manual"]);
});

test.each([
  [["hooks", "send", "stripe"], "write `relay hooks send <sender>"],
  [["hooks", "send", "strip", "a", "-"], "There are:\n  stripe\n  github"],
  [["hooks", "send", "toString", "a", "-"], 'no sender is called "toString"'],
  [[...args, "--too", "x"], "Write `relay hooks send <sender>"],
  [[...args, "--to", "ftp://localhost/"], "is no address"],
  [[...args, "--to", "nonsense"], "is no address"],
])("%j is told what is wrong", async (typed, text) => {
  const { isOk, output } = await createShop({ input: paid }).run(...typed);

  expect(isOk).toBe(false);
  expect(output).toContain(text);
});

test.each([
  ["", "is no JSON"],
  ["{", "is no JSON"],
  ["[{}, {}]", "there are 2 events in"],
])("%j is no event", async (input, text) => {
  const { output } = await createShop({ input }).run(...args);

  expect(output).toContain(text);
});

test("of what is no JSON nothing is written, because it may be a secret", async () => {
  const input = '{ "password": hunter2 }';
  const { output } = await createShop({ input }).run(...args);

  expect(output).toContain("is no JSON");
  expect(output).not.toContain("hunter");
});

test("many messages in one request of WhatsApp are not one event", async () => {
  const secrets = ["a-secret"];
  const text = { type: "text", text: { body: "hi" } };
  const value = { messages: [text, text] };

  const jobs = {
    webhooks: dock({ whatsapp: whatsapp({ secrets, verifyToken: "word" }) }),
  };

  const lines: string[] = [];

  const code = await runCli(
    [
      ...["hooks", "send", "whatsapp", "message.text", "a.json"],
      ...["--to", "http://localhost:3000/"],
    ],
    {
      ...createTerminal(".", () => {}),
      complain: (line) => lines.push(line),
      load: async () => ({ relay: new Relay({ store: memory(), jobs }) }),
      read: async () =>
        JSON.stringify({
          entry: [{ changes: [{ field: "messages", value }] }],
        }),
    },
  );

  expect(code).toBe(2);
  expect(lines.join("\n")).toContain("there are 2 events in a.json");
});

test.each([
  [["192.168.0.4"], "shop.localhost is not this machine"],
  [["127.0.0.1", "::ffff:10.0.0.1"], "shop.localhost is not this machine"],
  [[], "shop.localhost has no address on this machine"],
])("a name that leads to %j gets nothing", async (addresses, text) => {
  const { run, asked } = createShop({ input: paid, addresses });

  const { code, output } = await run(
    ...args,
    "--to",
    "http://shop.localhost/a",
  );

  expect(code).toBe(2);
  expect(output).toContain(text);
  expect(asked).toEqual([]);
});

test("without an address it asks for one", async () => {
  const { run } = createShop({ input: paid, address: "" });

  expect((await run(...args)).output).toContain(
    "--to http://localhost:3000/webhooks/stripe",
  );
});

test("answers a program", async () => {
  const { run } = createShop({ input: paid });
  const { output } = await run(...args, "--id", "evt_1", "--json");

  expect(JSON.parse(output)).toEqual({
    ok: true,
    id: "evt_1",
    status: 200,
    answer: "queued",
    reason: null,
    misfit: null,
    next: [],
  });
});
