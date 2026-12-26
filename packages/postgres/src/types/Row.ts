/** One row of an answer. Relay asks only for texts, numbers and booleans, which every driver reads in the same way. */
export type Row = { [column: string]: unknown };
