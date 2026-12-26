/** The schema of the job has read it a moment ago, so it is there. */
export const insist = <Value>(value: Value | null): Value => {
  if (value === null) {
    throw new Error("Dock did not write this.");
  }

  return value;
};
