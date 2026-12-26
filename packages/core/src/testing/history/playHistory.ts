import { findDifference } from "src/testing/history/findDifference";
import { shortenHistory } from "src/testing/history/shortenHistory";
import type { Step } from "src/types/internal/Step";
import type { StoreHarness } from "src/types/StoreHarness";

/** Checks that a store does the same as the memory in every step, and tells the shortest story in which it does not. */
export const playHistory = async <Transaction>(
  create: () => Promise<StoreHarness<Transaction>>,
  steps: Step[],
) => {
  const find = async (some: Step[]) => findDifference(await create(), some);
  const first = await find(steps);

  if (first === null) {
    return;
  }

  const shortest = await shortenHistory(
    first.steps,
    async (some) => (await find(some)) !== null,
  );

  const { store, memory, steps: story } = (await find(shortest)) ?? first;
  const lines = story.map((step, at) => `  ${at + 1}. ${JSON.stringify(step)}`);

  throw new Error(
    [
      "After these steps, the store and the memory say something else.",
      lines.join("\n"),
      `The store:  ${JSON.stringify(store)}\nThe memory: ${JSON.stringify(memory)}`,
    ].join("\n\n"),
  );
};
