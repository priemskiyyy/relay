import type { Job } from "src/types/Job";
import type { JobDefinition } from "src/types/JobDefinition";
import type { Until } from "src/types/Until";
import { createRules } from "src/utils/internal/createRules";
import { toIssues } from "src/utils/internal/toIssues";
import { toUntil } from "src/utils/internal/toUntil";

/**
 * Says what work there is. It does nothing yet: `Relay` gives it a name, and a worker gives it a handler.
 *
 * @example
 * ```ts
 * export const sendInvoice = job({
 *   input: z.object({ order: z.object({ id: z.string() }) }),
 *   unique: { by: ({ order }) => order.id, until: "forever" },
 *   retry: { times: 5, first: "10s" },
 * });
 * ```
 */
export function job<Input, Output, Rule extends Until = never>(
  definition: JobDefinition<Input, Output, Rule>,
): Job<Input, Output, [Rule] extends [never] ? false : true>;

// Whether somebody wrote `unique` is known to a condition in the types, and the overload keeps that away from the code.
export function job<Input, Output>({
  input,
  unique,
  lane,
  ...rest
}: JobDefinition<Input, Output>): Job<Input, Output> {
  return {
    "~relay": {
      type: "job",
      isUnique: unique !== undefined,
      rules: createRules({
        ...rest,
        until: toUntil(unique?.until ?? "forever"),
        atOnce: lane?.atOnce ?? null,
        read: async (value) => {
          const result = await input["~standard"].validate(value);

          if (result.issues !== undefined) {
            return { status: "refused", issues: toIssues(result.issues) };
          }

          const output = result.value;

          return {
            status: "fits",
            output,
            place: () => ({
              key: unique?.by(output) ?? null,
              lane: lane?.by(output) ?? "",
            }),
          };
        },
      }),
    },
  };
}
