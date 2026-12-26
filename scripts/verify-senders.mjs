import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { workspace } from "./packages.mjs";

// The senders publish libraries that check their own signatures. What Dock signs, these have to take, and what these sign, Dock has to take. Everything stays on this machine: the secrets are made up, and no webhook is sent to anybody.
//
//   pnpm build && pnpm test:senders
//
// It is no part of `pnpm check`, because it needs the network and always takes their newest version.

const LIBRARIES = [
  "stripe",
  "standardwebhooks",
  "@octokit/webhooks-methods",
  "@paddle/paddle-node-sdk",
  "@linear/sdk",
  "@slack/bolt",
  "@shopify/shopify-api",
  "twilio",
];

const folder = mkdtempSync(path.join(tmpdir(), "senders-"));

const loadSender = (name) =>
  import(
    pathToFileURL(path.join(workspace, `packages/dock/dist/senders/${name}.js`))
  );

/** Loaded from a file in the folder into which they were installed. */
const theirs = async (name) => {
  const { load } = await import(pathToFileURL(path.join(folder, "load.mjs")));

  return load(name);
};

/** What Dock would send for this event, signed. */
const write = async ({ spec, secrets: [secret] }, type, data) => {
  const now = Date.now();
  const id = `evt_${now}`;

  const { json, headers = {} } = spec.write({
    id,
    type,
    data,
    at: new Date(now),
  });

  const body = JSON.stringify(json);
  const draft = { headers: new Headers(headers), body, now };

  return {
    id,
    body,
    headers: { ...headers, ...(await spec.proof.sign(draft, secret)) },
  };
};

/** Whether Dock takes this. */
const take = async ({ spec, secrets }, body, headers) => {
  const delivery = { headers: new Headers(headers), body, now: Date.now() };

  assert.equal(await spec.proof.refuse(delivery, secrets), null);

  const changed = { ...delivery, body: `${body} ` };

  assert.equal(await spec.proof.refuse(changed, secrets), "wrong signature");
};

const secret = "a-secret-that-is-made-up";
const secrets = [secret];
const seconds = () => Math.floor(Date.now() / 1_000);

const CHECKS = {
  stripe: async () => {
    const { stripe } = await loadSender("stripe");
    const { default: Stripe } = await theirs("stripe");
    const mine = stripe({ secrets });
    const client = new Stripe("sk_test_made_up");

    const { id, body, headers } = await write(mine, "invoice.paid", {
      id: "in_1",
    });

    const event = client.webhooks.constructEvent(
      body,
      headers["stripe-signature"],
      secret,
    );

    assert.equal(event.id, id);
    assert.equal(event.type, "invoice.paid");
    assert.deepEqual(event.data.object, { id: "in_1" });

    await take(mine, body, {
      "stripe-signature": client.webhooks.generateTestHeaderString({
        payload: body,
        secret,
      }),
    });
  },
  "standard webhooks": async () => {
    const { standard } = await loadSender("standard");
    const { Webhook } = await theirs("standardwebhooks");
    const key = `whsec_${Buffer.from("a key of twenty-four bytes").toString("base64")}`;
    const mine = standard({ secrets: [key] });
    const library = new Webhook(key);

    const { id, body, headers } = await write(mine, "user.created", {
      id: "u_1",
    });

    assert.equal(library.verify(body, headers).type, "user.created");

    await take(mine, body, {
      "webhook-id": id,
      "webhook-timestamp": `${seconds()}`,
      "webhook-signature": library.sign(id, new Date(), body),
    });
  },
  github: async () => {
    const { github } = await loadSender("github");
    const { sign, verify } = await theirs("@octokit/webhooks-methods");
    const mine = github({ secrets });
    const { body, headers } = await write(mine, "issues.opened", { issue: 7 });

    assert.equal(
      await verify(secret, body, headers["x-hub-signature-256"]),
      true,
    );

    await take(mine, body, { "x-hub-signature-256": await sign(secret, body) });
  },
  paddle: async () => {
    const { paddle } = await loadSender("paddle");
    const { Paddle } = await theirs("@paddle/paddle-node-sdk");
    const mine = paddle({ secrets });

    const { id, body, headers } = await write(mine, "customer.created", {
      id: "ctm_1",
    });

    const event = await new Paddle("made_up").webhooks.unmarshal(
      body,
      secret,
      headers["paddle-signature"],
    );

    assert.equal(event.eventId, id);
    assert.equal(event.eventType, "customer.created");
    assert.equal(event.data.id, "ctm_1");
  },
  linear: async () => {
    const { linear } = await loadSender("linear");
    const { LinearWebhookClient } = await theirs("@linear/sdk/webhooks");
    const mine = linear({ secrets });

    const { body, headers } = await write(mine, "Issue.create", {
      data: { id: "i_1" },
    });

    const { webhookTimestamp } = JSON.parse(body);

    assert.equal(
      new LinearWebhookClient(secret).verify(
        Buffer.from(body),
        headers["linear-signature"],
        webhookTimestamp,
      ),
      true,
    );
  },
  slack: async () => {
    const { slack } = await loadSender("slack");
    const { verifySlackRequest } = await theirs("@slack/bolt");
    const mine = slack({ secrets });
    const { body, headers } = await write(mine, "app_mention", { text: "hi" });

    const verify = (text) =>
      verifySlackRequest({
        signingSecret: secret,
        body: text,
        headers: {
          "x-slack-signature": headers["x-slack-signature"],
          "x-slack-request-timestamp": Number(
            headers["x-slack-request-timestamp"],
          ),
        },
      });

    verify(body);
    assert.throws(() => verify(`${body} `));
  },
  twilio: async () => {
    const { twilio } = await loadSender("twilio");

    const {
      getExpectedBodyHash,
      getExpectedTwilioSignature,
      validateRequestWithBody,
    } = await theirs("twilio/lib/webhooks/webhooks.js");

    const address = "https://shop.com/webhooks/twilio";
    const mine = twilio({ secrets, address });

    const { body, headers } = await write(
      mine,
      "com.twilio.messaging.message.delivered",
      { messageSid: "SM1" },
    );

    const signed = `${address}?bodySHA256=${getExpectedBodyHash(body)}`;

    assert.equal(
      validateRequestWithBody(
        ...[secret, headers["x-twilio-signature"], signed, body],
      ),
      true,
    );

    for (const algorithm of ["HMAC_SHA1", "HMAC_SHA256"]) {
      await take(mine, body, {
        "x-twilio-signature": getExpectedTwilioSignature(
          ...[secret, signed, {}, algorithm],
        ),
        "x-twilio-webhooks-signature-settings": `key=one,algorithm=${algorithm}`,
      });
    }
  },
  shopify: async () => {
    const { shopify } = await loadSender("shopify");

    await theirs("@shopify/shopify-api/adapters/node");

    const { shopifyApi, ApiVersion } = await theirs("@shopify/shopify-api");
    const mine = shopify({ secrets });
    const { body, headers } = await write(mine, "orders/create", { id: 7 });

    const library = shopifyApi({
      apiKey: "made_up",
      apiSecretKey: secret,
      hostName: "localhost",
      apiVersion: Object.values(ApiVersion).at(-1),
      isEmbeddedApp: false,
    });

    const answer = await library.webhooks.validate({
      rawBody: body,
      rawRequest: {
        method: "POST",
        url: "/",
        headers: {
          ...headers,
          "x-shopify-shop-domain": "made-up.myshopify.com",
          "x-shopify-api-version": "2026-10",
          "x-shopify-webhook-id": "w_1",
        },
      },
    });

    assert.equal(answer.valid, true, JSON.stringify(answer));
    assert.equal(answer.topic, "ORDERS_CREATE");
  },
};

const failed = [];

try {
  writeFileSync(path.join(folder, "package.json"), '{"private":true}');

  writeFileSync(
    path.join(folder, "load.mjs"),
    "export const load = (name) => import(name);",
  );

  execFileSync(
    "npm",
    ["install", "--ignore-scripts", "--no-audit", "--no-fund", ...LIBRARIES],
    { cwd: folder, stdio: "ignore" },
  );

  for (const [name, check] of Object.entries(CHECKS)) {
    try {
      await check();
      console.log(`ok     ${name}`);
    } catch (error) {
      failed.push(`WRONG  ${name}: ${error.stack}`);
    }
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}

if (failed.length > 0) {
  console.log(failed.join("\n"));
  process.exit(1);
}
