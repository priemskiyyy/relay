import { tellStory } from "src/testing/simulation/tellStory";
import type { Attack } from "src/types/Attack";
import type { PlannedTrouble } from "src/types/internal/PlannedTrouble";
import type { SimulationSetup } from "src/types/internal/SimulationSetup";
import type { StoryStep } from "src/types/internal/StoryStep";
import type { RelayStore } from "src/types/RelayStore";
import type { Tree } from "src/types/Tree";
import { assertWholeNumber } from "src/utils/internal/assertWholeNumber";
import { toReason } from "src/utils/internal/toReason";

/** A slow worker has the longest stories, so they come last. */
const isLong = (planned: PlannedTrouble[]) =>
  planned.at(-1)?.trouble === "takes too long";

/** The same trouble, and one more at any later step. */
const listNext = (planned: PlannedTrouble[], steps: StoryStep[]) => {
  const last = planned.at(-1)?.step ?? -1;

  return steps.flatMap(({ label, can }, step) => {
    if (step <= last) {
      return [];
    }

    return can.map((trouble) => [...planned, { step, label, trouble }]);
  });
};

/** The reason first, and then the story, one step on each line. */
const toStoryError = (error: unknown, { lines }: { lines: string[] }) => {
  const story = lines.map((line, at) => `  ${at + 1}. ${line}`);

  return new Error([toReason(error), "", ...story].join("\n"), {
    cause: error,
  });
};

/** Tells every story with no trouble, then with one, and so on. The first one that ends badly is the shortest. */
export const attackApp = async <
  T extends Tree,
  Transaction,
  World extends object,
>(
  relay: { tree: T; real: RelayStore<Transaction> },
  setup: SimulationSetup<T, Transaction, World>,
  { troubles = 2, ...attack }: Attack<T, Transaction, World>,
) => {
  assertWholeNumber("troubles", { value: troubles, least: 0 });

  const answeredAtOnce = new Set<string>();
  let usual = Infinity;

  /** The steps of a story that ends well. */
  const tell = async (planned: PlannedTrouble[]) => {
    const begun = performance.now();

    const { story, problem } = await tellStory(relay, setup, {
      ...attack,
      planned,
      usual,
      answeredAtOnce,
    });

    if (problem !== null) {
      throw toStoryError(problem.error, story);
    }

    // The first one may wait for a database that starts, so the quickest one says how long they take.
    usual = Math.min(usual, performance.now() - begun);

    return story.steps;
  };

  let row: PlannedTrouble[][] = [[]];
  let stories = 0;

  for (let level = 0; level <= troubles; level += 1) {
    const next: PlannedTrouble[][] = [];

    for (const planned of row) {
      next.push(...listNext(planned, await tell(planned)));
      stories += 1;
    }

    row = [
      ...next.filter((planned) => !isLong(planned)),
      ...next.filter(isLong),
    ];
  }

  return { stories };
};
