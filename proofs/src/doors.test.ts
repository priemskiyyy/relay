import { dock, follow, pick, toText } from "@priemskiyyy/dock";
import type { Note, Sender } from "@priemskiyyy/dock";
import { github } from "@priemskiyyy/dock/github";
import { linear } from "@priemskiyyy/dock/linear";
import { paddle } from "@priemskiyyy/dock/paddle";
import { revenuecat } from "@priemskiyyy/dock/revenuecat";
import { shopify } from "@priemskiyyy/dock/shopify";
import { slack } from "@priemskiyyy/dock/slack";
import { standard } from "@priemskiyyy/dock/standard";
import { stripe } from "@priemskiyyy/dock/stripe";
import { telegram } from "@priemskiyyy/dock/telegram";
import { twilio } from "@priemskiyyy/dock/twilio";
import { whatsapp } from "@priemskiyyy/dock/whatsapp";
import { Relay } from "@priemskiyyy/relay";
import fc from "fast-check";
import { Pool } from "pg";
import { breakJson } from "src/breakJson.fixture";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { pg } from "src/utils/pg";
import { expect, test } from "vitest";
import { z } from "zod";

// Whatever a sender signs, however strange, the door says yes or no. It never asks them to send again what will never be right, and a worker never dies of it.

const secrets = ["whsec_YS1sb25nLXNlY3JldA=="];
const something = z.unknown();
const kept = z.object({ kept: z.string() });
const DELIVERED = "com.twilio.messaging.message.delivered";

const setup = {
  secrets,
  follow: {
    it: follow({
      on: ["*"],
      data: something,
      id: (data) => [toText(pick(data, "id")) ?? "nobody", "always"],
    }),
  },
};

const more = { ...setup, envelope: something };

const senders = {
  stripe: stripe({ ...more, events: { "invoice.paid": something } }),
  paddle: paddle({ ...more, events: { "transaction.completed": kept } }),
  revenuecat: revenuecat({ ...more, events: { RENEWAL: something } }),
  slack: slack({ ...more, events: { app_mention: something } }),
  shopify: shopify({ ...more, events: { "orders/create": something } }),
  whatsapp: whatsapp({
    ...{ ...more, verifyToken: "word" },
    events: { "message.text": something },
  }),
  standard: standard({ ...more, events: { "user.created": something } }),
  github: github({ ...setup, events: { "issues.opened": something } }),
  linear: linear({ ...setup, events: { "Issue.create": something } }),
  telegram: telegram({ ...setup, events: { message: something } }),
  twilio: twilio({
    ...{ ...more, address: "https://shop.com/webhooks" },
    events: { [DELIVERED]: something },
  }),
};

const NAMES = [
  "stripe",
  "paddle",
  "revenuecat",
  "slack",
  "shopify",
  "whatsapp",
  "standard",
  "github",
  "linear",
  "telegram",
  "twilio",
] satisfies (keyof typeof senders)[];

/** What stands in each, so that a broken one is nearly right. */
const ABOUT: { [name: string]: object } = {
  stripe: { account: "acct_1", livemode: true },
  slack: { team_id: "T1" },
  shopify: { "x-shopify-shop-domain": "ada.myshopify.com" },
  whatsapp: { id: "waba_1" },
  twilio: { source: "/2010-04-01/Accounts/AC1/Messages/SM1.json" },
};

const webhook = fc.record({
  name: fc.constantFrom(...NAMES),
  id: fc.uuid(),
  data: fc.oneof(
    fc.constant({ kept: "yes", id: "1" }),
    fc.object({ maxDepth: 2 }),
    fc.jsonValue(),
  ),
  toJson: breakJson,
  toBody: fc.oneof(
    { weight: 20, arbitrary: fc.constant((text: string) => text) },
    fc.constant((text: string) => text.replace(/\d+/, "1e999")),
    fc.constant((text: string) => `\uFEFF${text}`),
    fc.nat(300).map((end) => (text: string) => text.slice(0, end)),
  ),
  /** What they say in a header may be another word, too. */
  toHeader: fc.oneof(
    { weight: 10, arbitrary: fc.constant((text: string) => text) },
    fc
      .string({ unit: "grapheme-ascii", maxLength: 20 })
      .map((text) => () => text),
  ),
});

test("what is signed and broken is taken or refused, and no worker dies of it", async () => {
  const pool = new Pool({
    connectionString: await createDatabase("doors"),
    max: 10,
  });

  const notes: Note[] = [];
  const answers = new Map<string, number>();
  const done = { events: 0, looks: 0 };

  const webhooks = dock(senders, { onReceive: (note) => notes.push(note) });
  const relay = new Relay({ store: pg({ pool }), jobs: { webhooks } });

  const handle = async () => {
    done.events += 1;
  };

  const look = async () => {
    done.looks += 1;
  };

  const mine = { follow: { it: { look, everyone: () => [] } } };

  const worker = relay.worker({
    webhooks: {
      stripe: { ...mine, "invoice.paid": handle, missed: null },
      paddle: { ...mine, "transaction.completed": handle },
      revenuecat: { ...mine, RENEWAL: handle },
      slack: { ...mine, app_mention: handle },
      shopify: { ...mine, "orders/create": handle },
      whatsapp: { ...mine, "message.text": handle },
      standard: { ...mine, "user.created": handle },
      github: { ...mine, "issues.opened": handle },
      linear: { ...mine, "Issue.create": handle },
      telegram: { ...mine, message: handle },
      twilio: { ...mine, [DELIVERED]: handle },
    },
  });

  try {
    await fc.assert(
      fc.asyncProperty(webhook, async (one) => {
        const { name } = one;
        const { spec, events }: Sender = senders[name];
        const [type = ""] = Object.keys(events);

        const written = spec.write({
          id: one.id,
          type,
          at: new Date(),
          data: one.data,
          envelope: ABOUT[name],
        });

        const body = one.toBody(JSON.stringify(one.toJson(written.json)) ?? "");

        const said = Object.fromEntries(
          Object.entries(written.headers ?? {}).map(([header, value]) => [
            header,
            one.toHeader(value),
          ]),
        );

        const proof = await spec.proof.sign(
          { headers: new Headers(said), body, now: Date.now() },
          secrets[0] ?? "",
        );

        const answer = await relay.jobs.webhooks[name](
          new Request("http://localhost/", {
            method: "POST",
            body,
            headers: { ...said, ...proof },
          }),
        );

        const told = `${answer.status}`;

        answers.set(told, (answers.get(told) ?? 0) + 1);

        // Signed well, so it is stored, or it is no event. Linear writes into the body when it signed, and that may be broken.
        expect(name === "linear" && told === "401" ? "400" : told).toMatch(
          /^(200|400)$/,
        );
      }),
      { numRuns: 3_000 },
    );

    expect(notes.filter(({ answer }) => answer === "unavailable")).toEqual([]);

    // Neither nearly all nor nearly none, or it would prove nothing.
    expect(answers.get("200")).toBeGreaterThan(1_000);
    expect(answers.get("400")).toBeGreaterThan(100);

    await worker.drain();

    // All of the table. One that threw waits for its next try, and `failed` shows only the first hundred.
    const { rows } = await pool.query<{ state: string; why: string | null }>(
      "select distinct state, split_part(reason, ': ', 1) as why from jobs where task <> 'webhooks.again'",
    );

    const wanted: unknown = expect.stringContaining(
      "paddle changed the shape of transaction.completed",
    );

    expect(rows.toSorted((a, b) => a.state.localeCompare(b.state))).toEqual([
      { state: "DONE", why: null },
      {
        state: "STOPPED",
        why: wanted,
      },
    ]);

    // Many looks at the same one are one, as long as it waits.
    expect(done.events).toBeGreaterThan(300);
    expect(done.looks).toBeGreaterThan(300);
  } finally {
    await pool.end();
  }
}, 120_000);
