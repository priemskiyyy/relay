import { Relay } from "@priemskiyyy/relay";
import type { memory } from "@priemskiyyy/relay/testing";
import { acme } from "src/utils/acme.fixture";
import { dock } from "src/utils/dock";
import { z } from "zod";

/** The version of the app before `startVersion`. It knows neither refunds nor whom to follow. */
export const startOldVersion = (store: ReturnType<typeof memory>) => {
  const sender = acme({
    secrets: ["a-long-secret"],
    events: { "order.sent": z.object({ id: z.string() }) },
  });

  const relay = new Relay({
    store,
    jobs: { webhooks: dock({ acme: sender }) },
  });

  return {
    jobs: relay.jobs.webhooks,
    worker: relay.worker({
      webhooks: { acme: { "order.sent": async () => {} } },
    }),
  };
};
