import { runCrashes } from "src/runCrashes.fixture";
import { expect, test } from "vitest";

const JOBS = 15_000;

test(
  "every job is written once, whoever dies",
  { timeout: 120_000 },
  async ({ annotate }) => {
    const seen = await runCrashes({
      name: "crash",
      jobs: JOBS,
      isCareless: false,
    });

    await annotate(`With finish: ${JSON.stringify(seen)}`);

    expect(seen).toMatchObject({ written: JOBS, different: JOBS });
    expect(seen.kills).toBeGreaterThan(5);
    expect(seen.again).toBeGreaterThan(0);
  },
);

test(
  "without finish, the same deaths write a job twice",
  { timeout: 120_000 },
  async ({ annotate }) => {
    const seen = await runCrashes({
      name: "careless",
      jobs: JOBS,
      isCareless: true,
    });

    await annotate(`Without finish: ${JSON.stringify(seen)}`);

    expect(seen.different).toBe(JOBS);
    expect(seen.written).toBeGreaterThan(JOBS);
  },
);
