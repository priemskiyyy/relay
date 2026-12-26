import type { RelayStore } from "@priemskiyyy/relay";

/** Asks PostgreSQL one question, with the client of the app. */
export type Ask = NonNullable<RelayStore<never>["~ask"]>;
