import type { Relay, Tree } from "@priemskiyyy/relay";

/** One job of the app, with the name that is stored and its rules. */
export type Job = Relay<Tree, never>["~relay"]["jobs"][number];
