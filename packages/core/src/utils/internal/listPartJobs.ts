import type { NamedJob } from "src/types/internal/NamedJob";
import type { PartRules } from "src/types/PartRules";
import { toNamedJob } from "src/utils/internal/toNamedJob";

const toPlace = (path: string[], job: string) => {
  if (job === "") {
    return path;
  }

  return [...path, job];
};

/** What a part brings, each under a name below its own. */
export const listPartJobs = (path: string[], rules: PartRules): NamedJob[] =>
  Object.entries(rules.jobs).map(([job, node]) => ({
    ...toNamedJob(toPlace(path, job), node),
    path,
    part: { rules, job },
  }));
