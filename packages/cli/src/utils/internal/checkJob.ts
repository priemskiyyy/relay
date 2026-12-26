import type { Count } from "src/types/internal/Count";
import type { Finding } from "src/types/internal/Finding";
import type { Job } from "src/types/internal/Job";
import { toCount } from "src/utils/internal/toCount";
import { toWords } from "src/utils/internal/toWords";

/** A worker looks at least every few seconds, so by then somebody would have taken it. */
const ONE_MINUTE = 60_000;

/** What is wrong with one kind of job. */
export const checkJob = (
  { name, path: [group = name], type }: Job,
  { waiting, due, late, running, ended, failed }: Count,
) => {
  const findings: Finding[] = [];
  const who = `Does a machine do \`${group}\`?`;

  // Between two jobs of a worker nothing runs for a moment, so what is over counts too.
  if (running === 0 && ended === 0 && late > ONE_MINUTE) {
    findings.push({
      label: "LATE",
      job: name,
      text: `${name}: ${toCount(due)} due, the first ${toWords(late)} ago, and nobody works on them. ${who}`,
    });
  }

  if (type === "schedule" && waiting === 0 && running === 0) {
    findings.push({
      label: "LATE",
      job: name,
      text: `${name}: no next run is planned. ${who}`,
    });
  }

  if (failed > 0) {
    findings.push({
      label: "FAILED",
      job: name,
      text: `${name}: ${toCount(failed)} failed for good. \`relay replay ${name}\` shows why`,
    });
  }

  return findings;
};
