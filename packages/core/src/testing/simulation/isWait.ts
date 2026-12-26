/** What somebody asks a promise for who waits for its answer. */
export const isWait = (
  key: string | symbol,
): key is "then" | "catch" | "finally" =>
  key === "then" || key === "catch" || key === "finally";
