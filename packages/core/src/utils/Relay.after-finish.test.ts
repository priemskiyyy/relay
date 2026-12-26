import { FIRST_JOB } from "src/testing/firstJob.fixture";
import { memory } from "src/testing/memory";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { Tools } from "src/types/Tools";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { expect, test } from "vitest";
import { z } from "zod";

/** One job that is over with `finish`, and then does this. */
const goOn = async (
  after: (tools: Tools<MemoryTransaction>) => Promise<unknown>,
) => {
  const store = memory();

  const relay = new Relay({
    store,
    jobs: { pay: job({ input: z.object({}), timeout: "20ms" }) },
  });

  const rows: string[] = [];
  const endings: string[] = [];
  const heard: unknown[] = [];

  await relay.jobs.pay({}, { tx: "none" });

  const worker = relay.worker(
    {
      pay: async (_, tools) => {
        await tools.finish(async (tx) => {
          rows.push(`try ${tools.job.attempt}`);
          tx.undo.push(() => rows.pop());
        });
        await after(tools);
      },
    },
    {
      around: async (_, run) => {
        const ending = await run();

        endings.push(ending.kind);

        return ending;
      },
      onError: (error, { during, job: which }) => {
        heard.push(during, which, error);
      },
    },
  );

  await store.advanceTo("1d", worker.drain);

  return { rows, endings, heard, failed: await relay.jobs.pay.failed() };
};

const cases: {
  name: string;
  after: Parameters<typeof goOn>[0];
  reason: string;
}[] = [
  {
    name: "throws",
    after: async () => {
      throw new Error("the mail service is down");
    },
    reason: "the mail service is down",
  },
  {
    name: "says later",
    after: async ({ later }) => later("5m"),
    reason: "later",
  },
  {
    name: "says fail",
    after: async ({ fail }) => fail("the order is gone"),
    reason: "the order is gone",
  },
  {
    name: "says fail, and somebody catches it",
    after: async ({ fail }) => {
      try {
        fail("the order is gone");
      } catch {
        return "nobody hears of it";
      }
    },
    reason: "the order is gone",
  },
  {
    name: "takes too long",
    after: () => new Promise(() => {}),
    reason: "took longer than 20ms",
  },
];

test.each(cases)(
  "a job that $name after finish is done, and somebody hears of it",
  async ({ after, reason }) => {
    expect(await goOn(after)).toEqual({
      rows: ["try 1"],
      endings: ["DONE"],
      heard: [
        "run",
        { name: "pay", id: FIRST_JOB },
        new Error(
          `This came after \`finish\`, when the job was over, so it is not tried again: ${reason}`,
        ),
      ],
      failed: [],
    });
  },
);

test("what caused it is told too", async () => {
  const cause = new Error("the mail service is down");

  const { heard } = await goOn(async () => {
    throw cause;
  });

  expect(heard.at(-1)).toHaveProperty("cause", cause);
});

test("a job that goes on after finish and ends well is no trouble", async () => {
  expect(await goOn(async () => "sent")).toEqual({
    rows: ["try 1"],
    endings: ["DONE"],
    heard: [],
    failed: [],
  });
});
