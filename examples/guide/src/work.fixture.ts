import { job, Relay } from "@priemskiyyy/relay";
import type { WorkOf } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { z } from "zod";

export const relay = new Relay({
  store: memory(),
  jobs: { fetchStatement: job({ input: z.object({ id: z.string() }) }) },
});

export type Work = WorkOf<typeof relay>;
