import { hash } from "src/utils/internal/hash";
import { isSame } from "src/utils/internal/isSame";

/** Compares their fingerprints, so that the time it takes says nothing, not even how long the right one is. */
export const isSameText = async (one: string, other: string) =>
  isSame(await hash(one), await hash(other));
