import type { OnError } from "src/types/OnError";
import { toReason } from "src/utils/internal/toReason";

/** What the console says without `onError`. The error of a client often has its request in it, with the key, and a job may have thrown it. So of a job it gets the reason alone, which is what the table keeps as well. */
export const logError: OnError = (error, { during, job }) => {
  if (job === null) {
    console.error(`relay: trouble during "${during}"`, error);

    return;
  }

  const name = `${job.name} ${job.id}`;

  if (during === "job") {
    console.error(`relay: ${name} failed for good: ${toReason(error)}`);

    return;
  }

  console.error(
    `relay: trouble during "${during}" of ${name}: ${toReason(error)}`,
  );
};
