import type { Said } from "src/types/internal/Said";

/** The end of a command. The code is 0 when all is fine, 1 when there is something to look at, and 2 when it could not run. */
export type Outcome = { code: number; said: Said };
