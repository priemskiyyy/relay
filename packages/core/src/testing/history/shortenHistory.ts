import type { Step } from "src/types/internal/Step";

/** Test runners stop a test after five seconds, and a longer story is better than none. */
const PATIENCE = 2_500;

/** Leaves out whatever is not needed to see the same failure, big parts first. */
export const shortenHistory = async (
  steps: Step[],
  isFailing: (steps: Step[]) => Promise<boolean>,
) => {
  const end = performance.now() + PATIENCE;

  const leaveOut = async (from: Step[], size: number) => {
    let shortest = from;
    let at = from.length - size;

    while (at >= 0 && performance.now() < end) {
      const shorter = shortest.toSpliced(at, size);

      if (await isFailing(shorter)) {
        shortest = shorter;
      }

      at -= size;
    }

    return shortest;
  };

  let shortest = steps;

  for (const size of [16, 8, 4, 2, 1, 1]) {
    shortest = await leaveOut(shortest, size);
  }

  return shortest;
};
