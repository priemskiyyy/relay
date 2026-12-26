import type { Job } from "src/types/internal/Job";

/** How the jobs with this name find their way again. A part, such as a `dock`, names its jobs itself, so it takes the old name of all of them, and not that of one. */
export const adviseRename = (name: string, jobs: Job[]) => {
  for (const { path, part } of jobs) {
    if (part === null || part.job === "" || !name.endsWith(`.${part.job}`)) {
      continue;
    }

    const before = name.slice(0, -part.job.length - 1);

    return `If \`${path.join(".")}\` was called \`${before}\` before, write \`was: ["${before}"]\` in its options, and that is for all its jobs`;
  }

  return `Was it renamed? Write \`was: ["${name}"]\``;
};
