import type { Duration } from "@priemskiyyy/relay";
import type { StormStep } from "src/types/internal/StormStep";

const WAITS: Duration[] = ["1s", "1m", "10m", "1h", "5h", "1d"];

/** How often one event comes. Most come once. */
const COPIES = [1, 1, 1, 1, 1, 1, 2, 2, 3];

/** One of ten is lost. */
const LOST = 0.1;

/** How often something else happens between two events. */
const WORK = 0.4;
const WAIT = 0.25;

const take = <Item>(items: Item[], chance: number) =>
  items[Math.floor(chance * items.length)];

const shuffle = (names: string[], next: () => number) =>
  names
    .map((name) => ({ name, place: next() }))
    .toSorted((one, other) => one.place - other.place)
    .map(({ name }) => name);

/** One story: each event some times or never, in any order, with work and time between them. */
export const createStormSteps = (
  names: string[],
  { next, mayLose }: { next: () => number; mayLose: boolean },
): StormStep[] => {
  const sent = names.flatMap((name) => {
    const isLost = next() < LOST;
    const copies = take(COPIES, next()) ?? 1;

    if (isLost && mayLose) {
      return [];
    }

    return Array.from({ length: copies }, () => name);
  });

  return shuffle(sent, next).flatMap((name) => {
    const steps: StormStep[] = [{ kind: "send", name }];

    if (next() < WORK) {
      steps.push({ kind: "work" });
    }

    if (next() < WAIT) {
      steps.push({ kind: "wait", time: take(WAITS, next()) ?? "1h" });
    }

    return steps;
  });
};
