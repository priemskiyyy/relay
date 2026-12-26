import type { Handler } from "src/types/Handler";
import type { PartHandlers } from "src/types/internal/PartHandlers";
import type { Job } from "src/types/Job";
import type { Part } from "src/types/Part";
import type { Schedule } from "src/types/Schedule";

/**
 * The same tree as the jobs, with a handler for each of them, and none for anything else.
 *
 * @example
 * ```ts
 * const work: Handlers<typeof tree, Transaction> = { billing: { sendInvoice } };
 * ```
 */
export type Handlers<T, Transaction> = T extends Schedule
  ? Handler<{ at: Date }, Transaction>
  : T extends Job<unknown, infer Output>
    ? Handler<Output, Transaction>
    : T extends Part<infer Shape>
      ? PartHandlers<Shape, Transaction>
      : { [Name in keyof T]: Handlers<T[Name], Transaction> };
