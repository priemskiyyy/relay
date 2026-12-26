import type { JobRules } from "src/types/internal/JobRules";

/**
 * A kind of work, made by `job`.
 *
 * @example
 * ```ts
 * const sendInvoice: Job = job({ input: z.object({ order: z.string() }) });
 * ```
 */
export type Job<
  Input = unknown,
  Output = unknown,
  IsUnique extends boolean = boolean,
> = {
  "~relay": {
    type: "job";
    isUnique: IsUnique;
    rules: JobRules;
    types?: { input: Input; output: Output } | undefined;
  };
};
