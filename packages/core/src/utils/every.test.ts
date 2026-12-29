import { memory } from "src/testing/memory";
import type { Schedule } from "src/types/Schedule";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { every } from "src/utils/every";
import { getNextRun } from "src/utils/internal/getNextRun";
import { Relay } from "src/utils/Relay";
import { expect, test } from "vitest";

const HOUR = 3_600_000;

const listRuns = (
  { "~relay": { when } }: Schedule,
  from: string,
  count = 3,
) => {
  const runs: string[] = [];
  let now = Date.parse(from);

  while (runs.length < count) {
    now = getNextRun(when, now);
    runs.push(new Date(now).toISOString().replace(":00.000Z", "Z"));
  }

  return runs;
};

test("a period is counted from the epoch, so all machines agree", () => {
  expect(listRuns(every("10m"), "2026-01-01T00:03:00Z")).toEqual([
    "2026-01-01T00:10Z",
    "2026-01-01T00:20Z",
    "2026-01-01T00:30Z",
  ]);
});

test("a day has its time on the wall, in summer and in winter", () => {
  const daily = every("day", { at: "09:00", zone: "Europe/Berlin" });

  expect(listRuns(daily, "2026-03-27T12:00:00Z")).toEqual([
    "2026-03-28T08:00Z",
    "2026-03-29T07:00Z",
    "2026-03-30T07:00Z",
  ]);
});

test("a run that the clocks move to midnight is still the one of the day before", () => {
  const weekly = every("saturday", { at: "23:30", zone: "America/Nuuk" });

  // There the clocks skip the last hour of this Saturday, so it is Sunday already.
  expect(listRuns(weekly, "2026-03-29T00:50:00Z", 2)).toEqual([
    "2026-03-29T01:00Z",
    "2026-04-05T00:30Z",
  ]);
});

test("a weekday comes once a week", () => {
  const weekly = every("monday", { at: "00:30", zone: "Asia/Tokyo" });

  expect(listRuns(weekly, "2026-01-01T00:00:00Z")).toEqual([
    "2026-01-04T15:30Z",
    "2026-01-11T15:30Z",
    "2026-01-18T15:30Z",
  ]);
});

test("a time that the clocks skip is done right after they do", () => {
  const daily = every("day", { at: "02:30", zone: "Europe/Berlin" });

  expect(listRuns(daily, "2026-03-28T12:00:00Z")).toEqual([
    "2026-03-29T01:00Z",
    "2026-03-30T00:30Z",
    "2026-03-31T00:30Z",
  ]);
});

test("a time that comes twice is done once", () => {
  const daily = every("day", { at: "02:30", zone: "Europe/Berlin" });

  expect(listRuns(daily, "2026-10-24T12:00:00Z")).toEqual([
    "2026-10-25T00:30Z",
    "2026-10-26T01:30Z",
    "2026-10-27T01:30Z",
  ]);
});

test.for([
  { zone: "America/New_York", at: "00:00" },
  { zone: "America/New_York", at: "02:15" },
  { zone: "Australia/Lord_Howe", at: "00:00" },
  { zone: "Australia/Lord_Howe", at: "02:15" },
  { zone: "Asia/Kathmandu", at: "00:00" },
  { zone: "Asia/Kathmandu", at: "02:15" },
] satisfies { zone: string; at: `${number}:${number}` }[])(
  "in $zone at $at, a day has one run",
  ({ zone, at }) => {
    const runs = listRuns(
      every("day", { at, zone }),
      "2026-01-01T12:00:00Z",
      365,
    );

    const gaps = runs.slice(1).map((run, index) => {
      const before = runs[index] ?? "";

      return (
        Date.parse(run.replace("Z", ":00Z")) -
        Date.parse(before.replace("Z", ":00Z"))
      );
    });

    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(23 * HOUR);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(25 * HOUR);
  },
);

test("a time may be written without its zero", () => {
  const { when } = every("day", { at: "9:00", zone: "UTC" })["~relay"];

  expect(when).toMatchObject({ time: "09:00" });
});

test("a schedule that cannot work is refused where it is written", () => {
  expect(() => every("0m")).toThrow('every("0m") would never stop');
  expect(() => callUntyped(every, "day")).toThrow("needs a time and a zone");
  expect(() => every("day", { at: "24:00", zone: "UTC" })).toThrow(
    '"24:00" is not a time of day',
  );
  expect(() => every("day", { at: "09:00", zone: "Berlin" })).toThrow(
    '"Berlin" is not a time zone',
  );
});

/** Asks for a run whose every try fails, and says after how many minutes each of them came, up to the next run. */
const fail = async (schedule: ReturnType<typeof every>) => {
  const store = memory();
  const begun = await store.now();
  const relay = new Relay({ store, jobs: { schedule } });
  const minutes: number[] = [];

  const worker = relay.worker(
    {
      schedule: async () => {
        minutes.push(Math.floor(((await store.now()) - begun) / 60_000));

        throw new Error("the service is away");
      },
    },
    { onError: () => {} },
  );

  await relay.jobs.schedule.now();
  await store.advanceTo("40m", worker.drain);

  return minutes;
};

test("the next run of a short schedule is as good as another try, so few of them wait at once", async () => {
  const often = await fail(every("7m"));

  expect(often.filter((minute) => minute < 7)).toEqual([0, 0, 0, 0, 0, 0]);
});

test("a schedule with an hour or more between its runs is as patient as a job", async () => {
  const patient = [0, 0, 0, 0, 0, 0, 1, 2, 4, 8, 17, 27, 37];

  expect(await fail(every("1h"))).toEqual(patient);
  expect(await fail(every("day", { at: "09:00", zone: "UTC" }))).toHaveLength(
    13,
  );
});

test("whoever says how often gets that", async () => {
  expect(await fail(every("59m", { retry: { times: 1 } }))).toEqual([0, 0]);
});
