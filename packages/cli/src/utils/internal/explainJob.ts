import type { Ask } from "src/types/internal/Ask";
import type { FoundJob } from "src/types/internal/FoundJob";
import type { Job } from "src/types/internal/Job";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";
import { explainWaiting } from "src/utils/internal/explainWaiting";
import { toWords } from "src/utils/internal/toWords";

/** What a job does now, and why it does not do more. */
export const explainJob = async (
  ask: Ask,
  { job, found }: { job: Job; found: FoundJob },
): Promise<string> => {
  const {
    name,
    path: [group = name],
    rules,
  } = job;

  if (found.state === "WAITING") {
    if (found.starts <= 0) {
      return explainWaiting(ask, { job, found });
    }

    return `waits for its try number ${found.attempt + 1}, in ${toWords(found.starts)}`;
  }

  if (found.state === "RUNNING") {
    const running = `is running, its try number ${found.attempt}. If its worker is gone,`;

    if (found.ends > 0 && found.attempt > rules.retry.times) {
      return `${running} it fails for good in ${toWords(found.ends)}, because this is its last try`;
    }

    if (found.ends > 0) {
      return `${running} another one takes it in ${toWords(found.ends)}`;
    }

    return `lost its worker, and nobody has taken it for ${toWords(-found.ends)}. Does a machine do \`${group}\`?`;
  }

  if (found.state === "DONE" && found.reason !== null) {
    return `failed for good ${toWords(-found.ended)} ago, with its try number ${found.attempt}, and somebody dismissed it`;
  }

  if (found.state === "DONE") {
    return `is done for ${toWords(-found.ended)}, with its try number ${found.attempt}`;
  }

  if (found.state === "STOPPED") {
    return `failed for good ${toWords(-found.ended)} ago, with its try number ${found.attempt}. \`relay replay ${name} ${found.id}\` takes it again, and \`relay dismiss ${name} ${found.id}\` lets it be`;
  }

  return assertUnreachable(found);
};
