/** What the schema of a job made of a value. `place` is a function, because only an order needs to know where it belongs. */
export type Reading =
  | {
      status: "fits";
      output: unknown;
      place: () => { key: string | null; lane: string };
    }
  | { status: "refused"; issues: string };
