import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { step } from "src/createStep.fixture";
import { playHistory } from "src/testing/history/playHistory";
import type { StoreHarness } from "src/types/StoreHarness";

const RUNS = 60;

/** Tear reads this number too. Each run gets half a second, which is about four times what it needs. */
const asked = Number.parseInt(process.env.PBT_MAX_RUNS ?? "", 10) || RUNS;

/** Random histories of any length. `PBT_MAX_RUNS=600` looks for more than a minute. The player makes the story short, because it knows what a step is: in 70 seconds tear took a story of 542 choices down to 456, and the player to 6 of its 38 steps in 5. */
export const testHistories = <Transaction>(
  name: string,
  create: () => Promise<StoreHarness<Transaction>>,
) => {
  // An array of tear has eight entries on average, and it takes more to find something. A minimum would be longer, but could not shrink.
  const histories = gen
    .array(gen.array(step, { maxLength: 12 }), { maxLength: 12 })
    .map((parts) => parts.flat());

  propTest(
    `${name}: whatever happens, it says what the memory says`,
    {
      // Without a budget of 30 seconds, which a slow machine would not keep.
      profile: "nightly",
      timeout: Math.max(120_000, asked * 500),
      maxRuns: RUNS,
      slowCaseMs: null,
      maxShrinkTrials: 0,
    },
    property(histories, async (steps, context) => {
      for (const { kind } of steps) {
        context.collect(kind);
      }

      await playHistory(create, steps);
    }),
  );
};
