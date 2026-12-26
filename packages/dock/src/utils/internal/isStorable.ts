/** What PostgreSQL and JavaScript can walk through without running out of their stack is some thousands. Nobody sends more than ten or twenty. */
const DEEPEST = 500;

/** Whether this comes back from a database as it was. JSON may have the number `1e999`, which is read as something that no JSON can say again. */
export const isStorable = (value: unknown, depth = 0): boolean => {
  if (typeof value === "number") {
    return Number.isFinite(value);
  }

  if (typeof value !== "object" || value === null) {
    return true;
  }

  const inside: unknown[] = Object.values(value);

  return depth < DEEPEST && inside.every((one) => isStorable(one, depth + 1));
};
