import { Relay } from "@priemskiyyy/relay";
import type { WorkOf } from "@priemskiyyy/relay";
import { postgres } from "@priemskiyyy/relay-postgres";
import * as billing from "src/billing.jobs";
import * as photos from "src/photos.jobs";
import { sql } from "src/sql";
import { webhooks } from "src/webhooks";

export const relay = new Relay({
  store: postgres({ sql }),
  jobs: { billing, photos, webhooks },
});

export const { jobs } = relay;

export type Work = WorkOf<typeof relay>;
