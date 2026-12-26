import { inspect } from "node:util";
import { dock } from "@priemskiyyy/dock";
import { stripe } from "@priemskiyyy/dock/stripe";
import { Relay } from "@priemskiyyy/relay";
import type { Tree } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { createShop } from "src/hooks/shop.fixture";
import { runCli } from "src/utils/runCli";
import { expect, test } from "vitest";
import { z } from "zod";

const names = ["send", "storm", "learn", "check", "again"];

test.each([[[]], [["--help"]], [["hooks", "send", "--help"]]])(
  "%j lists the commands",
  async (args) => {
    const { code, output } = await createShop().run(...args);

    expect(code).toBe(0);

    for (const name of names) {
      expect(output).toContain(`relay hooks ${name}`);
    }
  },
);

test.each([
  [["hooks"]],
  [["hooks", "sent"]],
  [["hook", "send"]],
  [["hooks", "constructor"]],
])("%j is none, so it lists them, and is not well", async (args) => {
  const { code, output } = await createShop().run(...args);

  expect(code).toBe(2);
  expect(output).toContain(`relay: there is no command "${args.join(" ")}".`);
  expect(output).toContain("relay hooks send");
});

test("a program reads the list too", async () => {
  for (const words of [["--json"], ["doctor", "--help", "--json"]]) {
    const { code, output } = await createShop().run(...words);

    const { ok, commands, next } = z
      .looseObject({ commands: z.array(z.unknown()) })
      .parse(JSON.parse(output));

    expect([code, ok, next]).toEqual([0, true, []]);
    expect(commands).toHaveLength(9);
    expect(commands[0]).toEqual({
      usage: "relay doctor",
      about:
        "What is wrong with the jobs. It only reads, and ends with 1 when something is",
    });
  }
});

test("what could not run is told to a person, and to a program", async () => {
  const { run } = createShop({ input: "{" });
  const words = ["hooks", "send", "stripe", "invoice.paid", "-"];
  const { code, output } = await run(...words, "--json", "--to", "nowhere");

  expect(code).toBe(2);

  expect(JSON.parse(output)).toEqual({
    ok: false,
    error: '"nowhere" is no address.',
    next: ["One looks like http://localhost:3000/webhooks/stripe"],
  });

  expect(await run(...words, "--to", "nowhere")).toEqual({
    code: 2,
    isOk: false,
    output: `relay: "nowhere" is no address.
-> One looks like http://localhost:3000/webhooks/stripe`,
  });
});

test("no log writes the secrets that the command finds", () => {
  const { webhooks } = createShop().relay.jobs;

  for (const text of [
    JSON.stringify(webhooks),
    inspect(webhooks, { depth: null, showHidden: true }),
  ]) {
    expect(text).not.toContain("the-secret");
  }
});

const typeWith = async (jobs: Tree, words: string[]) => {
  const lines: string[] = [];

  const write = (line: string) => {
    lines.push(line);
  };

  const code = await runCli(["hooks", ...words], {
    say: write,
    complain: write,
    question: null,
    load: async () => ({ relay: new Relay({ store: memory(), jobs }) }),
    read: async () => "{}",
    lookup: async () => ["127.0.0.1"],
    fetch: async () => Response.json({ answer: "queued" }),
  });

  return { code, output: lines.join("\n") };
};

test("a relay without webhooks", async () => {
  const { code, output } = await typeWith({ mails: {} }, ["again"]);

  expect(code).toBe(2);
  expect(output).toContain("relay: this relay takes no webhooks.");
});

const createDock = () =>
  dock({ stripe: stripe({ secrets: ["whsec_a-test"], events: {} }) });

test("webhooks in a group, and in several", async () => {
  const jobs = { shop: { webhooks: createDock() }, others: createDock() };
  const to = ["--to", "http://localhost:3000/"];
  const send = ["send", "stripe", "a", "-", ...to];

  expect((await typeWith({ shop: jobs.shop }, send)).code).toBe(0);

  expect((await typeWith(jobs, send)).output).toBe(
    'relay: two senders are called "stripe".',
  );

  const { output } = await typeWith(jobs, ["again", "--json"]);

  // One for each of them.
  expect(JSON.parse(output)).toMatchObject({ ok: true, ordered: 2 });
});
