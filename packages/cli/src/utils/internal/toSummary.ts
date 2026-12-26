/** `40 queued, 80 duplicate`: how often each answer came. */
export const toSummary = (counts: { [answer: string]: number }) =>
  Object.entries(counts)
    .map(([answer, count]) => `${count} ${answer}`)
    .join(", ");
