import { dock, follow } from "@priemskiyyy/dock";
import { github } from "@priemskiyyy/dock/github";
import { shopify } from "@priemskiyyy/dock/shopify";
import { slack } from "@priemskiyyy/dock/slack";
import { standard } from "@priemskiyyy/dock/standard";
import { stripe } from "@priemskiyyy/dock/stripe";
import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { runCli } from "src/utils/runCli";
import { z } from "zod";

const SECRET = "the-secret-of-the-server";

const createSenders = (secret: string) => ({
  stripe: stripe({
    secrets: [secret],
    events: {
      "invoice.paid": z.object({ customer: z.string(), total: z.number() }),
    },
    follow: {
      customer: follow({
        on: ["customer.subscription.*"],
        data: z.object({ customer: z.string() }),
        id: ({ customer }) => customer,
      }),
    },
  }),
  github: github({
    secrets: [secret],
    events: { "issues.opened": z.object({ action: z.literal("opened") }) },
  }),
  clerk: standard({
    secrets: [btoa(secret)],
    events: { "user.created": z.unknown() },
  }),
  shopify: shopify({
    secrets: [secret],
    envelope: z.object({ "x-shopify-shop-domain": z.string() }),
    events: { "orders/create": z.object({ id: z.number() }) },
  }),
  slack: slack({
    secrets: [secret],
    envelope: z.object({ team_id: z.string() }),
    events: { app_mention: z.object({ text: z.string() }) },
    follow: {
      channel: follow({
        on: ["message"],
        data: z.object({ channel: z.string() }),
        envelope: z.object({ team_id: z.string() }),
        id: ({ channel }, { team_id: team }) => `${team}/${channel}`,
      }),
    },
  }),
});

const createRelay = (store: ReturnType<typeof memory>, secret: string) =>
  new Relay({
    store,
    jobs: { webhooks: dock(createSenders(secret), { onReceive: () => {} }) },
  });

/** A shop with its server, and the command beside it. `answer` is a server of your own. */
export const createShop = ({
  input = "",
  files = {},
  secret = SECRET,
  address = "http://localhost:3000/webhooks/",
  answer,
  addresses = ["127.0.0.1", "::1"],
}: {
  /** What is piped in, and what stands in every file that has no text of its own. */
  input?: string;
  files?: { [name: string]: string };
  /** What the command signs with. The server has its own. */
  secret?: string;
  address?: string;
  answer?: (request: Request) => Promise<Response>;
  /** Where every name leads to. */
  addresses?: string[];
} = {}) => {
  const store = memory();
  const relay = createRelay(store, SECRET);
  const config = { relay: createRelay(store, secret), address };

  const {
    stripe: stripeDoor,
    github: githubDoor,
    shopify: shopifyDoor,
    slack: slackDoor,
  } = relay.jobs.webhooks;

  const doors = new Map([
    ["github", githubDoor],
    ["shopify", shopifyDoor],
    ["slack", slackDoor],
  ]);

  const asked: string[] = [];

  /** Types `relay ...`, and answers with all that it wrote. */
  const run = async (...words: string[]) => {
    const lines: string[] = [];

    const write = (line: string) => {
      lines.push(line);
    };

    const code = await runCli(words, {
      say: write,
      complain: write,
      question: null,
      load: async () => config,
      read: async (file) => files[file] ?? input,
      lookup: async () => addresses,
      fetch: (url, init) => {
        asked.push(url);

        const door = doors.get(url.split("/").at(-1) ?? "") ?? stripeDoor;

        return (answer ?? door)(new Request(url, init));
      },
    });

    return { code, isOk: code === 0, output: lines.join("\n") };
  };

  return { relay, run, asked };
};
