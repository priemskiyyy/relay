import type { Duration } from "@priemskiyyy/relay";

/** One thing that happens in a story of `storm`. */
export type StormStep =
  | { kind: "send"; name: string }
  | { kind: "work" }
  | { kind: "wait"; time: Duration };
