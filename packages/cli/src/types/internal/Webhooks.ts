import type { Dock } from "src/types/internal/Dock";

/** What the commands about webhooks need of an app. */
export type Webhooks = {
  docks: Dock[];
  /** Where its server listens on this machine, when the `relay.config` says so. */
  address: string | null;
};
