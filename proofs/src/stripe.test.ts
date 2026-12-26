import { spawn } from "node:child_process";
import path from "node:path";
import { text } from "node:stream/consumers";
import { startStripe } from "src/startStripe.fixture";
import { describe, test, vi } from "vitest";

// `pnpm test:stripe` needs an account at Stripe, so it runs only when somebody has one. Here a small Stripe of our own shows that the command does what it says. What Stripe itself does is seen only there.

const SCRIPT = path.resolve("proofs/stripe.mjs");
const KEY = "sk_test_of_nobody";

type Theirs = Awaited<ReturnType<typeof startStripe>>;
type Trouble = Parameters<typeof startStripe>[0];

const start = (
  { address, home }: Theirs,
  { key = KEY, words = [] }: { key?: string; words?: string[] } = {},
) => {
  const child = spawn(process.execPath, [...words, SCRIPT], {
    env: {
      ...process.env,
      PATH: `${home}${path.delimiter}${process.env.PATH ?? ""}`,
      STRIPE_API: address,
      STRIPE_TEST_KEY: key,
      SECONDS_TO_WAIT: "3",
    },
  });

  const code = new Promise((resolve) => {
    child.once("close", resolve);
  });

  const said = Promise.all([text(child.stdout), text(child.stderr)]);

  return {
    interrupt: () => child.kill("SIGINT"),
    end: async () => ({ code: await code, said: (await said).join("") }),
  };
};

const run = async (theirs: Theirs, options?: { key: string }) =>
  start(theirs, options).end();

const TROUBLES: { trouble: Trouble; says: string[] }[] = [
  {
    trouble: "signs with another secret",
    says: [
      "refused: wrong signature",
      "The webhook of cus_1 was not done after 3 seconds",
    ],
  },
  {
    trouble: "lists nothing",
    says: ["The lost webhook of cus_2 was not done after 3 seconds"],
  },
  {
    trouble: "is never ready",
    says: ["not ready after 3 seconds", "Getting ready..."],
  },
];

/** What somebody else's code does to the script. At the first port that is looked for, nothing is there yet that could be cleaned up, and everything is still to come. */
const BREAKS = [
  {
    when: "in the middle",
    says: "Out of nowhere",
    source: 'setTimeout(() => { throw new Error("Out of nowhere"); }, 1_500);',
  },
  {
    when: "before anything has begun",
    says: "Out of nowhere",
    source: `
import { Server } from "node:net";

const { listen } = Server.prototype;

Server.prototype.listen = function (...given) {
  Server.prototype.listen = listen;
  queueMicrotask(() => { throw new Error("Out of nowhere"); });

  return listen.apply(this, given);
};
`,
  },
  {
    when: "a signal, while the folder of the database is made",
    says: "Stopped.",
    source: `
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const { mkdtempSync } = fs;

fs.mkdtempSync = (...given) => {
  const home = mkdtempSync(...given);

  process.kill(process.pid, "SIGINT");

  return home;
};

syncBuiltinESMExports();
`,
  },
];

describe.concurrent("the proof with a real Stripe", { timeout: 60_000 }, () => {
  test("takes one webhook, and finds the one that never came", async ({
    expect,
    onTestFinished,
  }) => {
    const theirs = await startStripe();

    onTestFinished(theirs.stop);

    const { code, said } = await run(theirs);

    expect(said).toContain(
      "Stripe signed one webhook, and it was done once. The other one never came, and was found and done once too.",
    );
    expect(said).toContain("2026-01-01.test");
    expect(code).toBe(0);

    expect(theirs.seen).toMatchObject({ sent: 1, made: 2, troubles: [] });
    expect(theirs.seen.keys).toEqual(new Set([`Bearer ${KEY}`]));

    // Nothing of it stays there.
    expect(theirs.customers.size).toBe(0);
    expect(theirs.listeners.size).toBe(0);
  });

  test.for(TROUBLES)(
    "says what went wrong, and cleans up all the same: it $trouble",
    async ({ trouble, says }, { expect, onTestFinished }) => {
      const theirs = await startStripe(trouble);

      onTestFinished(theirs.stop);

      const { code, said } = await run(theirs);

      for (const words of says) {
        expect(said).toContain(words);
      }

      expect(code).toBe(1);
      expect(theirs.customers.size).toBe(0);
      expect(theirs.listeners.size).toBe(0);
    },
  );

  test("a customer who cannot be deleted keeps no other one, and is named", async ({
    expect,
    onTestFinished,
  }) => {
    const theirs = await startStripe("keeps the second customer");

    onTestFinished(theirs.stop);

    const { code, said } = await run(theirs);

    expect(said).toContain("cus_2 is still in your test account: Not now.");
    expect([...theirs.customers.keys()]).toEqual(["cus_2"]);
    expect(theirs.listeners.size).toBe(0);
    expect(code).toBe(1);
  });

  test("whoever stops it in the middle leaves nothing behind", async ({
    expect,
    onTestFinished,
  }) => {
    const theirs = await startStripe("lists nothing");

    onTestFinished(theirs.stop);

    const { interrupt, end } = start(theirs);

    await vi.waitFor(() => expect(theirs.customers.size).toBe(2), 30_000);
    interrupt();

    const { code, said } = await end();

    expect(said).toContain("Stopped.");
    expect(code).toBe(1);
    expect(theirs.customers.size).toBe(0);
    expect(theirs.listeners.size).toBe(0);
  });

  test.for(BREAKS)(
    "what nobody has expected leaves nothing behind either: $when",
    async ({ source, says }, { expect, onTestFinished }) => {
      const theirs = await startStripe();

      onTestFinished(theirs.stop);

      const { code, said } = await start(theirs, {
        words: [
          "--import",
          `data:text/javascript,${encodeURIComponent(source)}`,
        ],
      }).end();

      expect(said).toContain(says);
      expect(code).toBe(1);
      expect(theirs.customers.size).toBe(0);
      expect(theirs.listeners.size).toBe(0);
    },
  );

  test("touches nothing that is real", async ({ expect, onTestFinished }) => {
    const theirs = await startStripe();

    onTestFinished(theirs.stop);

    for (const key of ["", "sk_live_of_somebody", "rk_live_of_somebody"]) {
      const { code, said } = await run(theirs, { key });

      expect(said).toContain("STRIPE_TEST_KEY");
      expect(said).not.toContain("of_somebody");
      expect(code).toBe(2);
    }

    expect(theirs.seen.keys.size).toBe(0);
  });
});
