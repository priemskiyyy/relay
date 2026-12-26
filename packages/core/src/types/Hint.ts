declare const hint: unique symbol;

/**
 * A type no value has. The compiler prints its sentence at the mistake, and the sentence says what to write instead.
 *
 * @example
 * ```ts
 * type Input = Hint<"Write z.coerce.date() for a date">;
 * ```
 */
export type Hint<Sentence extends string> = { [hint]: Sentence };
