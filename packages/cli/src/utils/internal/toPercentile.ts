/** The time in which this share of all answers was there. Zero when there is none. */
export const toPercentile = (times: number[], share: number) => {
  const sorted = times.toSorted((one, other) => one - other);
  const place = Math.ceil(sorted.length * share) - 1;

  return sorted[place] ?? 0;
};
