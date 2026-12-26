import { createMemoryHarness } from "src/testing/createMemoryHarness";
import { HistorySide } from "src/testing/history/HistorySide";
import type { Step } from "src/types/internal/Step";
import type { StoreHarness } from "src/types/StoreHarness";

/** Plays the steps in this store and in memory, and compares after each one everything that both say. */
export const findDifference = async <Transaction>(
  harness: StoreHarness<Transaction>,
  steps: Step[],
) => {
  const memory = await createMemoryHarness();
  const real = new HistorySide(harness, await harness.store.now());
  const fake = new HistorySide(memory, await memory.store.now());

  for (const [index, step] of steps.entries()) {
    const mine = { said: await real.play(step), sees: await real.look() };
    const theirs = { said: await fake.play(step), sees: await fake.look() };

    if (JSON.stringify(mine) !== JSON.stringify(theirs)) {
      return { steps: steps.slice(0, index + 1), store: mine, memory: theirs };
    }
  }

  return null;
};
