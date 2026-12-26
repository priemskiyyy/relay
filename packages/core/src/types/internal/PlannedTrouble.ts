import type { Trouble } from "src/types/internal/Trouble";

/** This goes wrong at the step with this number. The label is there because a story may take another course. */
export type PlannedTrouble = { step: number; label: string; trouble: Trouble };
