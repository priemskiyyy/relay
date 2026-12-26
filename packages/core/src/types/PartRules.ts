import type { LooseHandler } from "src/types/internal/LooseHandler";
import type { Job } from "src/types/Job";
import type { PartTools } from "src/types/PartTools";
import type { Schedule } from "src/types/Schedule";
import type { SentEvent } from "src/types/SentEvent";

/**
 * What another library says to put its own jobs, calls and handlers among yours. See `part`.
 *
 * @example
 * ```ts
 * const rules: PartRules = { jobs, open, send, handle, isList };
 * ```
 */
export type PartRules<PartCalls extends object = object> = {
  /** Its jobs and schedules. `""` is the part itself, and every other name stands below it: `webhooks.follow`. */
  jobs: { [name: string]: Job | Schedule };
  /** Makes its calls. */
  open: <Transaction>(tools: PartTools<Transaction>) => PartCalls;
  /** Sends an event as its sender would, and answers with the status. Only tests do that. */
  send: <Transaction>(
    tools: PartTools<Transaction>,
    sent: SentEvent,
  ) => Promise<number>;
  /** From the handlers of the app to one for each of its jobs. A worker asks once, and it throws when one is missing. */
  handle: <Transaction>(
    handlers: unknown,
    tools: PartTools<Transaction>,
  ) => { [name: string]: LooseHandler<Transaction> };
  /** Which of its handlers answer with a list instead of doing work. See `Listing`. */
  isList: (path: string[]) => boolean;
};
