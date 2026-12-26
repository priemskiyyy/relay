import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { createDatabase } from "src/testing/createDatabase.fixture";

const FILE = fileURLToPath(new URL("crash.worker.ts", import.meta.url));

/** Longer than a lease, which is the timeout of the job and five seconds more. */
const NAP = 6_500;

type Options = { name: string; jobs: number; isCareless: boolean };

/** Lets three machines do these jobs, kills one after the other, puts some to sleep until their jobs belong to others, and counts what was written. */
export const runCrashes = async ({ name, jobs, isCareless }: Options) => {
  const url = await createDatabase(name);
  const pool = new Pool({ connectionString: url, max: 2 });
  const machines = new Set<ChildProcess>();
  const count = { kills: 0, naps: 0 };

  const start = () => {
    const machine = spawn(process.execPath, [FILE], {
      stdio: ["ignore", "ignore", "inherit"],
      env: {
        ...process.env,
        DATABASE_URL: url,
        CARELESS: isCareless ? "yes" : "no",
      },
    });

    machines.add(machine);
  };

  const pick = () => {
    const [machine] = [...machines].toSorted(() => Math.random() - 0.5);

    if (machine === undefined) {
      throw new Error("No machine is running");
    }

    machines.delete(machine);

    return machine;
  };

  const readLeft = async () => {
    const { rows } = await pool.query<{ left: number }>(
      "select count(*)::int as left from jobs where state <> 'DONE'",
    );

    return rows[0]?.left ?? 0;
  };

  await pool.query(
    `insert into jobs (task, key, lane, input)
    select 'work', 'k' || n, 'lane' || n % 50, json_build_object('number', n)
    from generate_series(1, $1::int) as n`,
    [jobs],
  );

  const asleep: Promise<void>[] = [];

  const nap = async () => {
    const machine = pick();

    count.naps += 1;
    machine.kill("SIGSTOP");
    start();
    await sleep(NAP);
    machine.kill("SIGCONT");
    // It has time to say that it is done with what is no longer its work.
    await sleep(1_000);
    machine.kill("SIGKILL");
  };

  try {
    start();
    start();
    start();

    while ((await readLeft()) > jobs / 5) {
      await sleep(200 + Math.random() * 300);

      if (count.naps < 3 && Math.random() < 0.3) {
        asleep.push(nap());
        continue;
      }

      pick().kill("SIGKILL");
      count.kills += 1;
      start();
    }

    await Promise.all(asleep);

    while ((await readLeft()) > 0) {
      await sleep(200);
    }

    const { rows } = await pool.query<{
      written: number;
      different: number;
      again: number;
    }>(
      `select count(*)::int as written, count(distinct text)::int as different,
        (select count(*)::int from jobs where turn > 1) as again
      from written`,
    );

    return { ...count, ...rows[0] };
  } finally {
    for (const machine of machines) {
      machine.kill("SIGKILL");
    }

    await pool.end();
  }
};
