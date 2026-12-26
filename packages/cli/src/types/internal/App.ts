import type { RelayStore } from "@priemskiyyy/relay";
import type { Ask } from "src/types/internal/Ask";
import type { Job } from "src/types/internal/Job";

/** The relay of the app, as far as a command needs it. */
export type App = {
  jobs: Job[];
  ask: Ask;
  store: Pick<RelayStore<never>, "replay" | "dismiss">;
};
