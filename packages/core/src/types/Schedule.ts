import type { JobRules } from "src/types/internal/JobRules";
import type { When } from "src/types/internal/When";

/**
 * Work that nobody orders, made by `every`. So it has no input: its handler is told which run it is.
 *
 * @example
 * ```ts
 * const cleanUp: Schedule = every("day", { at: "03:00", zone: "Europe/Berlin" });
 * ```
 */
export type Schedule = {
  "~relay": { type: "schedule"; when: When; rules: JobRules };
};
