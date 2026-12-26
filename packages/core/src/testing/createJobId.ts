/** An id as PostgreSQL gives it: the first half of the UUID counts, and the second is random, so that no other store has the same one. */
export const createJobId = (count: number) => {
  const digits = count.toString(16).padStart(15, "0");
  const chance = crypto.randomUUID().slice(-17);

  return `${digits.slice(0, 8)}-${digits.slice(8, 12)}-8${digits.slice(12)}-${chance}`;
};
