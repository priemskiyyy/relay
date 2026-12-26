import type { Job } from "src/types/internal/Job";
import { CommandError } from "src/utils/internal/CommandError";

/** The job with this name, or with this name of before. */
export const findJob = (jobs: Job[], name: string) => {
  const found = jobs.find(
    (job) => job.name === name || job.rules.was.includes(name),
  );

  if (found === undefined) {
    const names = jobs.map((job) => `  ${job.name}`);

    throw new CommandError(
      [`no job is called "${name}". There are:`, ...names].join("\n"),
    );
  }

  return found;
};
