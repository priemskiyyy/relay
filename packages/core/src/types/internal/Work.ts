import type { LooseHandler } from "src/types/internal/LooseHandler";
import type { NamedJob } from "src/types/internal/NamedJob";

/** A job and who does it. */
export type Work<Transaction> = {
  job: NamedJob;
  handle: LooseHandler<Transaction>;
};
