import { job, Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import type { Work } from "src/work.fixture";
import { relay } from "src/work.fixture";
import { expect, test, vi } from "vitest";
import { z } from "zod";

test("too early, and never", async () => {
  const answers = new Map([["ready", "https://bank.test/ready.pdf"]]);

  const bank = {
    find: async (id: string) => {
      if (id === "gone") {
        return { status: "gone" };
      }

      return { status: "there", url: answers.get(id) };
    },
  };

  const store = memory();
  const saved: string[] = [];

  const fetchStatement: Work["fetchStatement"] = async (
    { id },
    { finish, later, fail },
  ) => {
    const { status, url } = await bank.find(id);

    if (status === "gone") {
      return fail("the bank does not know it");
    }

    if (url === undefined) {
      return later("5m");
    }

    return finish(async (tx) => {
      saved.push(url);
      tx.undo.push(() => saved.pop());
    });
  };

  const here = relay.over(store);
  const worker = here.worker({ fetchStatement });

  await here.jobs.fetchStatement.many(
    [{ id: "ready" }, { id: "slow" }, { id: "gone" }],
    { tx: "none" },
  );
  await worker.drain();
  expect(saved).toHaveLength(1);
  expect(await here.jobs.fetchStatement.failed()).toMatchObject([
    { reason: "the bank does not know it" },
  ]);

  answers.set("slow", "https://bank.test/slow.pdf");
  store.advance("5m");
  await worker.drain();
  expect(saved).toHaveLength(2);
});

test("around every try, and trouble around the jobs", async () => {
  const lines: string[] = [];
  const log = { info: (line: string) => lines.push(line), error: vi.fn() };

  const { jobs, worker: createWorker } = new Relay({
    store: memory(),
    jobs: { greet: job({ input: z.object({}) }) },
  });

  const work = { greet: async () => {} };

  const worker = createWorker(work, {
    around: async (job, run) => {
      const ending = await run();

      log.info(`${job.name}, try ${job.attempt}: ${ending.kind}`);

      return ending;
    },
    onError: (error, { during, job }) => {
      log.error({ error, during, job });
    },
  });

  await jobs.greet({}, { tx: "none" });
  await worker.drain();
  expect(lines).toEqual(["greet, try 1: DONE"]);
  expect(log.error).not.toHaveBeenCalled();
});
