type PrefixOf<Name extends string> = Name extends `${infer First}.${infer Rest}`
  ? First | `${First}.${PrefixOf<Rest>}`
  : never;

/**
 * A name, or the beginning of some with a star: `customer.*`.
 *
 * @example
 * ```ts
 * const on: PatternOf<"customer.created" | "customer.deleted">[] = ["customer.*"];
 * ```
 */
export type PatternOf<Name extends string> = string extends Name
  ? string
  : Name | `${PrefixOf<Name>}.*` | "*";
