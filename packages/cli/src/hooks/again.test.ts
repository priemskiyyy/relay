import { dock } from "@priemskiyyy/dock";
import { github } from "@priemskiyyy/dock/github";
import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { createShop } from "src/hooks/shop.fixture";
import { createTerminal } from "src/utils/internal/createTerminal";
import { runCli } from "src/utils/runCli";
import { expect, test } from "vitest";

const HOUR = 3_600_000;

/** Types it in a shop, and answers with the times from which on Stripe was asked for what is missing. */
const typeAgain = async (...words: string[]) => {
  const { run, relay } = createShop();
  const said = await run("hooks", "again", ...words);
  const asked: number[] = [];

  const worker = relay.worker({
    webhooks: {
      stripe: {
        "invoice.paid": async () => {},
        missed: ({ since }) => {
          asked.push(since.getTime());

          return [];
        },
        follow: { customer: { look: async () => {}, everyone: () => [] } },
      },
      github: { "issues.opened": async () => {} },
      clerk: { "user.created": async () => {} },
      shopify: { "orders/create": async () => {} },
      slack: {
        app_mention: async () => {},
        follow: { channel: { look: async () => {}, everyone: () => [] } },
      },
    },
  });

  await worker.drain();

  return { ...said, asked };
};

test("asks for what never came, since three days", async () => {
  const { isOk, output, asked } = await typeAgain("--since", "3d");
  const [since = 0] = asked;

  expect(isOk).toBe(true);
  expect(output).toMatch(
    /^Your workers ask stripe for what never came since \d{4}-\S+\.$/m,
  );

  expect(output).toContain("They look at everybody whom you follow.");
  expect(Date.now() - since - 72 * HOUR).toBeLessThan(5_000);
  expect(Date.now() - since - 72 * HOUR).toBeGreaterThanOrEqual(0);
});

test("since a day", async () => {
  const day = new Date(Date.now() - 48 * HOUR).toISOString().slice(0, 10);
  const { asked } = await typeAgain("--since", day);

  expect(asked[0]).toBe(Date.parse(day));
});

test("without a time it only looks at everybody", async () => {
  const { code, output } = await typeAgain();

  expect(code).toBe(0);

  expect(output).toBe(
    [
      "They look at everybody whom you follow.",
      "-> Nobody was asked for what never came. With `--since 3d` they ask stripe",
      "-> What your workers find goes to `onReceive`",
    ].join("\n"),
  );
});

test("nobody has a list that could be asked", async () => {
  const jobs = {
    webhooks: dock({ github: github({ secrets: ["a-secret"] }) }),
  };

  const relay = new Relay({ store: memory(), jobs });
  const lines: string[] = [];

  const code = await runCli(["hooks", "again", "--since", "3d"], {
    ...createTerminal(".", () => {}),
    say: (line) => lines.push(line),
    load: async () => ({ relay }),
  });

  expect(code).toBe(1);

  expect(lines.join("\n")).toContain(
    "Nobody can be asked for what never came: github",
  );
});

test("further back than Dock remembers", async () => {
  const { code, output, asked } = await typeAgain("--since", "2020-12-24");

  expect(code).toBe(2);
  expect(output).toContain("Dock remembers for 90d what was done");
  expect(asked).toEqual([]);
});

test.each([
  "soon",
  "3",
  "3w",
  "-3d",
  "2999-01-01",
  "2025-13-45",
  "2025-02-31",
  "2025-02-31T10:00:00Z",
  "",
])("`--since %s` asks for nothing", async (since) => {
  const { code, output, asked } = await typeAgain(`--since=${since}`);

  expect(code).toBe(2);
  expect(output).toContain("is no time that is over");
  expect(asked).toEqual([]);
});
