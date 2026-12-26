import type { Job, Part, Schedule } from "@priemskiyyy/relay";
import type { EffectHandler } from "src/types/EffectHandler";
import type { EffectPartHandlers } from "src/types/internal/EffectPartHandlers";

/**
 * The same tree as the jobs, with a handler for each of them. `Needed` are the services that they need, for work that stands in a file of its own.
 *
 * @example
 * ```ts
 * type Work = EffectHandlers<typeof tree, Transaction, Mail | Images>;
 *
 * export const billing: Work["billing"] = { sendInvoice, remindUnpaid };
 * ```
 */
export type EffectHandlers<T, Transaction, Needed = never> = T extends Schedule
  ? EffectHandler<{ at: Date }, Transaction, Needed>
  : T extends Job<unknown, infer Output>
    ? EffectHandler<Output, Transaction, Needed>
    : T extends Part<infer Shape>
      ? EffectPartHandlers<Shape, Transaction, Needed>
      : { [Name in keyof T]: EffectHandlers<T[Name], Transaction, Needed> };
