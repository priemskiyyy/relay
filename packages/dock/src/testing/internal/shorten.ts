/** Leaves out one step after the other, as long as the story still goes wrong. What is left are the steps that matter. */
export const shorten = async <Step, Failure>(
  steps: Step[],
  {
    failure,
    tell,
  }: { failure: Failure; tell: (steps: Step[]) => Promise<Failure | null> },
): Promise<{ steps: Step[]; failure: Failure }> => {
  for (const at of steps.keys()) {
    const fewer = steps.toSpliced(at, 1);
    const again = await tell(fewer);

    if (again !== null) {
      return shorten(fewer, { failure: again, tell });
    }
  }

  return { steps, failure };
};
