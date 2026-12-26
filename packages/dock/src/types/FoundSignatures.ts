/**
 * The signatures that stand in a delivery.
 *
 * @example
 * ```ts
 * const found: FoundSignatures = { given: ["5257a8"], at: Date.now() };
 * ```
 */
export type FoundSignatures = {
  given: string[];
  /** When it was signed, in milliseconds. `null` when they do not say: then only the event itself tells an old one. */
  at: number | null;
};
