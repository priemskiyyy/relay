import type { Trouble } from "src/types/internal/Trouble";

/** One step of a story, and what could have gone wrong there. */
export type StoryStep = { label: string; can: Trouble[] };
