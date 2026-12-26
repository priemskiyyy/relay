import { github } from "src/senders/github";
import { linear } from "src/senders/linear";
import { paddle } from "src/senders/paddle";
import { revenuecat } from "src/senders/revenuecat";
import { shopify } from "src/senders/shopify";
import { slack } from "src/senders/slack";
import { standard } from "src/senders/standard";
import { stripe } from "src/senders/stripe";
import { telegram } from "src/senders/telegram";
import { twilio } from "src/senders/twilio";
import { whatsapp } from "src/senders/whatsapp";
import { testSender } from "src/testing/testSender";
import type { SenderSuite } from "src/types/SenderSuite";
import { acme } from "src/utils/acme.fixture";
import { describe, test } from "vitest";

const secrets: [string, string] = ["one-long-secret", "two-long-secret"];

const user = {
  type: "user.created",
  data: { id: "u1" },
  envelope: { instance_id: "ins_1" },
};

// The private key that the text of Standard Webhooks publishes, and one of our own.
const pair: [string, string] = [
  "whsk_4uKPjji/dhB8w6GW3YYDnIMYvXcdHrvH6lidTr4Z+EY=",
  `whsk_${btoa("another key of thirty-two bytes!")}`,
];

const SUITES: { [name: string]: Omit<SenderSuite, "test"> } = {
  stripe: {
    create: (all) => stripe({ secrets: all }),
    secrets,
    event: {
      type: "invoice.paid",
      data: { total: 5 },
      envelope: {
        account: "acct_1",
        data: { previous_attributes: { total: 4 } },
      },
    },
    isTimed: true,
  },
  paddle: {
    create: (all) => paddle({ secrets: all }),
    secrets,
    event: {
      type: "transaction.completed",
      data: { total: 5 },
      envelope: { notification_id: "ntf_9" },
    },
    isTimed: true,
  },
  revenuecat: {
    create: (all) => revenuecat({ secrets: all }),
    secrets,
    event: {
      type: "RENEWAL",
      data: { app_user_id: "ada" },
      envelope: { api_version: "2.0" },
    },
    isTimed: true,
  },
  github: {
    create: (all) => github({ secrets: all }),
    secrets,
    event: { type: "issues.opened", data: { issue: { number: 7 } } },
  },
  "github, a kind without actions": {
    create: (all) => github({ secrets: all }),
    secrets,
    event: { type: "push", data: { ref: "refs/heads/main" } },
  },
  "github, with a word that somebody has thought up": {
    create: (all) => github({ secrets: all }),
    secrets,
    event: { type: "repository_dispatch", data: { action: "deploy" } },
  },
  shopify: {
    create: (all) => shopify({ secrets: all }),
    secrets,
    event: {
      type: "orders/create",
      data: { total: "5.00" },
      envelope: { "x-shopify-shop-domain": "ada.myshopify.com" },
    },
  },
  linear: {
    create: (all) => linear({ secrets: all }),
    secrets,
    event: { type: "Issue.create", data: { data: { title: "x" } } },
    isTimed: true,
  },
  slack: {
    create: (all) => slack({ secrets: all }),
    secrets,
    event: {
      type: "app_mention",
      data: { text: "hi" },
      envelope: { team_id: "T1" },
    },
    isTimed: true,
  },
  telegram: {
    create: (all) => telegram({ secrets: all }),
    secrets,
    event: { type: "message", data: { text: "hi", date: 1 } },
    isToken: true,
  },
  "whatsapp, a message": {
    create: (all) => whatsapp({ secrets: all, verifyToken: "word" }),
    secrets,
    event: {
      type: "message.text",
      data: {
        from: "49",
        text: { body: "hi" },
        phone: "9",
        contacts: [{ profile: { name: "Ada" } }],
      },
    },
  },
  "whatsapp, what became of one": {
    create: (all) => whatsapp({ secrets: all, verifyToken: "word" }),
    secrets,
    event: {
      type: "status.delivered",
      data: { recipient_id: "49", phone: "9" },
      envelope: { id: "waba_1" },
    },
  },
  "whatsapp, what else they tell": {
    create: (all) => whatsapp({ secrets: all, verifyToken: "word" }),
    secrets,
    event: { type: "account_update", data: { event: "VERIFIED_ACCOUNT" } },
  },
  standard: {
    create: (all) => standard({ secrets: all }),
    secrets: [
      "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",
      "whsec_plJ3nmyCDGBKInavdOK15jsl",
    ],
    event: user,
    isTimed: true,
  },
  "standard, with a pair of keys": {
    create: (all) => standard({ secrets: all, endpoint: "ep_1" }),
    secrets: pair,
    event: user,
    isTimed: true,
  },
  twilio: {
    create: (all) =>
      twilio({ secrets: all, address: "https://shop.com/webhooks/twilio" }),
    secrets,
    event: {
      type: "com.twilio.messaging.message.delivered",
      data: { messageSid: "SM1" },
      envelope: { source: "/2010-04-01/Accounts/AC1/Messages/SM1.json" },
    },
  },
  "one of your own": {
    create: (all) => acme({ secrets: all }),
    secrets,
    event: { type: "order.paid", data: { total: 5 } },
  },
};

describe.each(Object.entries(SUITES))("%s", (_, suite) => {
  testSender({ test, ...suite });
});
