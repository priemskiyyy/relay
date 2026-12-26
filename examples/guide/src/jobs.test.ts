import { every, job, Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { expect, expectTypeOf, test } from "vitest";
import { z } from "zod";

const album = z.object({ album: z.string() });

const countAlbum = job({
  input: album,
  unique: { by: ({ album: id }) => id, until: "started" },
});

const importRows = job({
  input: z.object({ customer: z.string(), file: z.string() }),
  lane: { by: ({ customer }) => customer, atOnce: 1 },
  retry: { times: 10, first: "30s", longest: "1h" },
  timeout: "10m",
});

const remind = job({
  input: z.object({ day: z.coerce.date() }),
});

const day = z.union([z.date(), z.iso.datetime()]).pipe(z.coerce.date());

const cleanUp = every("10m");
const report = every("monday", { at: "08:00", zone: "Europe/Berlin" });
const backUp = every("day", { at: "03:00", zone: "UTC", timeout: "1h" });

const jobs = { countAlbum, importRows, remind, cleanUp, report, backUp };

test("a day comes back as a day", async () => {
  const store = memory();
  const relay = new Relay({ store, jobs: { remind } });
  const days: Date[] = [];
  const day = new Date("2026-12-24T00:00:00Z");

  await relay.jobs.remind({ day }, { tx: "none" });
  await relay
    .worker({
      remind: async (input) => {
        days.push(input.day);
      },
    })
    .drain();

  expect(days).toEqual([day]);
});

test("a day that is typed", async () => {
  expectTypeOf<z.input<typeof day>>().toEqualTypeOf<Date | string>();

  const typed = job({ input: z.object({ day }) });
  const relay = new Relay({ store: memory(), jobs: { typed } });
  const days: Date[] = [];
  const christmas = "2026-12-24T00:00:00Z";
  const none: { tx: "none" } = { tx: "none" };

  await relay.jobs.typed({ day: christmas }, none);
  await relay.jobs.typed({ day: new Date(christmas) }, none);

  await expect(
    relay.jobs.typed({ day: "christmas" }, none),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });

  await relay
    .worker({
      typed: async (input) => {
        days.push(input.day);
      },
    })
    .drain();

  expect(days).toEqual([new Date(christmas), new Date(christmas)]);
});

test("each schedule has one run that waits", async () => {
  const store = memory();
  const relay = new Relay({ store, jobs });
  const runs: string[] = [];

  const idle = async () => {};

  const worker = relay.worker({
    countAlbum: idle,
    importRows: idle,
    remind: idle,
    cleanUp: idle,
    report: async ({ at }) => {
      runs.push(at.toISOString());
    },
    backUp: idle,
  });

  await worker.drain();
  await store.advanceTo("8d", worker.drain);

  // The clock of the store starts on a Thursday in winter.
  expect(runs).toEqual(["2026-01-05T07:00:00.000Z"]);
});
