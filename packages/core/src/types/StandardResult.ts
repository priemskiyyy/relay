/**
 * What a schema says about a value.
 *
 * @example
 * ```ts
 * const result: StandardResult<string> = { value: "Ada" };
 * ```
 */
export type StandardResult<Output> =
  | { value: Output; issues?: undefined }
  | {
      issues: Iterable<{
        message: string;
        path?: Iterable<PropertyKey | { key: PropertyKey }> | undefined;
      }>;
    };
