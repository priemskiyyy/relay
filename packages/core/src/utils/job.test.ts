import { type } from "arktype";
import { memory } from "src/testing/memory";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import * as v from "valibot";
import { expect, test } from "vitest";
import { z } from "zod";

test("a job that cannot work is refused where it is written", () => {
  const input = z.object({});

  expect(() => callUntyped(job, { input, timeout: "10 minutes" })).toThrow(
    '"10 minutes" is not a duration',
  );
  expect(() => job({ input, timeout: "30d" })).toThrow("24 days at most");
  expect(() => job({ input, timeout: "9999999d" })).toThrow("a hundred years");
  expect(() => job({ input, retry: { times: 1.5 } })).toThrow("retry.times");
  expect(() => job({ input, retry: { times: -1 } })).toThrow("retry.times");
  expect(() => job({ input, retry: { first: "-1s" } })).toThrow("-1s");
  expect(() => job({ input, lane: { by: () => "", atOnce: 0 } })).toThrow(
    "lane.atOnce is 0",
  );
});

test("a half of a unit is a duration", async () => {
  const store = memory();

  const relay = new Relay({
    store,
    jobs: { one: job({ input: z.object({}) }) },
  });

  await relay.jobs.one({}, { tx: "none", in: "1.5h" });
  store.advance("89m");
  expect(await store.due(["one"])).toEqual([]);
  store.advance("1m");
  expect(await store.due(["one"])).toEqual(["one"]);
});

test("any schema that speaks Standard Schema fits", async () => {
  const jobs = {
    zod: job({ input: z.object({ id: z.string() }) }),
    valibot: job({ input: v.object({ id: v.string() }) }),
    arktype: job({ input: type({ id: "string" }) }),
  };

  const relay = new Relay({ store: memory(), jobs });
  const ids: string[] = [];

  const note = async ({ id }: { id: string }) => {
    ids.push(id);
  };

  for (const call of [relay.jobs.zod, relay.jobs.valibot, relay.jobs.arktype]) {
    await call({ id: "1" }, { tx: "none" });
    await expect(callUntyped(call, { id: 1 }, { tx: "none" })).rejects.toThrow(
      /id/,
    );
  }

  await relay.worker({ zod: note, valibot: note, arktype: note }).drain();
  expect(ids).toEqual(["1", "1", "1"]);
});

/** Fails every try of a job with these rules, and says after how many minutes each of them came. */
const fail = async (rules: Pick<Parameters<typeof job>[0], "retry">) => {
  const store = memory();
  const begun = await store.now();
  const minutes: number[] = [];

  const relay = new Relay({
    store,
    jobs: { mail: job({ input: z.object({}), ...rules }) },
  });

  const worker = relay.worker(
    {
      mail: async () => {
        minutes.push(Math.floor(((await store.now()) - begun) / 60_000));

        throw new Error("the mail service is away");
      },
    },
    { onError: () => {} },
  );

  await relay.jobs.mail({}, { tx: "none" });
  await store.advanceTo("3d", worker.drain);

  return minutes;
};

test("without `retry` a job outlives an outage of half an hour, and then it is given up", async () => {
  expect(await fail({})).toEqual([0, 0, 0, 0, 0, 0, 1, 2, 4, 8, 17, 27, 37]);
});

test("who waits longer at first waits no shorter later", async () => {
  expect(await fail({ retry: { first: "1h", times: 3 } })).toEqual([
    0, 60, 120, 180,
  ]);
  expect(await fail({ retry: { first: "5m", times: 4 } })).toEqual([
    0, 5, 15, 25, 35,
  ]);
});
