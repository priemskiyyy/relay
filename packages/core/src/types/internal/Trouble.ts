import type { TroubleAfter } from "src/types/internal/TroubleAfter";
import type { TroubleBefore } from "src/types/internal/TroubleBefore";

/** What can go wrong at one step of the work. */
export type Trouble = TroubleBefore | TroubleAfter;
