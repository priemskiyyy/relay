import type { StandardResult } from "src/types/StandardResult";

/**
 * Any schema that speaks [Standard Schema](https://standardschema.dev): Zod, Valibot, ArkType and others.
 *
 * @example
 * ```ts
 * const name: StandardSchema<string> = z.string();
 * ```
 */
export type StandardSchema<Input = unknown, Output = Input> = {
  "~standard": {
    version: 1;
    vendor: string;
    validate: (
      value: unknown,
    ) => StandardResult<Output> | Promise<StandardResult<Output>>;
    types?: { input: Input; output: Output } | undefined;
  };
};
