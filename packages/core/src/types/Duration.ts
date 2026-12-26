/**
 * How long, as a number and a unit.
 *
 * @example
 * ```ts
 * const wait: Duration = "10m";
 * ```
 */
export type Duration = `${number}${"ms" | "s" | "m" | "h" | "d"}`;
