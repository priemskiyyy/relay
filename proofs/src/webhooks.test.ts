import { runWebhooks } from "src/runWebhooks.fixture";
import { expect, test } from "vitest";

const EVENTS = 1_500;

test(
  "each webhook is done once, whether it came twice or never, and every copy is the newest",
  { timeout: 120_000 },
  async ({ annotate }) => {
    const seen = await runWebhooks(EVENTS);

    await annotate(JSON.stringify(seen));

    expect(seen).toMatchObject({
      sent: EVENTS,
      done: EVENTS,
      different: EVENTS,
      // Each lost one was found, and none that came was called lost.
      found: seen.lost,
      refused: 0,
      stale: 0,
      beside: 0,
      back: 0,
    });

    expect(seen.lost).toBeGreaterThan(EVENTS / 20);
  },
);
