import type { JobRules } from "src/types/internal/JobRules";
import type { When } from "src/types/internal/When";
import type { PartRules } from "src/types/PartRules";

/** One job, with the name that is stored. `part` is who brought it, and what it is called there. */
export type NamedJob = {
  name: string;
  path: string[];
  rules: JobRules;
  part: { rules: PartRules; job: string } | null;
} & ({ type: "job"; isUnique: boolean } | { type: "schedule"; when: When });
