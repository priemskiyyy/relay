import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { type } from "arktype";
import { acme } from "src/utils/acme.fixture";
import { dock } from "src/utils/dock";
import * as v from "valibot";
import { expect, test } from "vitest";
import { z } from "zod";
import { z as z3 } from "zod/v3";

const relay = new Relay({
  store: memory(),
  jobs: {
    webhooks: dock({
      acme: acme({
        secrets: ["a-long-secret"],
        names: ["in arktype", "in valibot", "in zod", "in zod 3"],
        events: {
          "in arktype": type({ at: "string.date.parse" }),
          "in valibot": v.object({
            at: v.pipe(
              v.string(),
              v.transform((text) => new Date(text)),
            ),
          }),
          "in zod": z.object({ at: z.string().pipe(z.coerce.date()) }),
          "in zod 3": z3.object({ at: z3.string().pipe(z3.coerce.date()) }),
        },
      }),
    }),
  },
});

test("a handler gets what its schema reads, whichever library that is from", async () => {
  const years: { [library: string]: number } = {};

  const keep = async (
    { at }: { at: Date },
    { event }: { event: { type: string } },
  ) => {
    years[event.type] = at.getUTCFullYear();
  };

  const app = simulate(relay, {
    world: () => ({}),
    work: () => ({
      webhooks: {
        acme: {
          "in arktype": keep,
          "in valibot": keep,
          "in zod": keep,
          "in zod 3": keep,
        },
      },
    }),
  });

  const { acme: send } = app.receive.webhooks;
  const sent = { at: "2026-01-01T00:00:00.000Z" };

  await send("in arktype", sent);
  await send("in valibot", sent);
  await send("in zod", sent);
  await send("in zod 3", sent);
  await app.run();

  expect(years).toEqual({
    "in arktype": 2026,
    "in valibot": 2026,
    "in zod": 2026,
    "in zod 3": 2026,
  });
  expect(await app.jobs.webhooks.failed()).toEqual([]);
});
