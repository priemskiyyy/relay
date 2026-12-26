import { performance } from "node:perf_hooks";
import { setTimeout } from "node:timers/promises";
import { job, Relay } from "@priemskiyyy/relay";
import { postgres, schema } from "@priemskiyyy/relay-postgres";
import connect from "postgres";
import { z } from "zod";

// Does the table hold a million waiting jobs? What a worker and an app ask is measured with 1,000 jobs and with 1,000,000. How fast a machine is says little, so the two are compared with each other.
//
//   pnpm test:load             a million
//   pnpm test:load 5000000     as many as you like

const FEW = 1000;
const MANY = Number.parseInt(process.argv[2] ?? "1000000", 10);
const WORK_FOR = 10_000;
// Times and milliseconds that a question may take longer when there is so much more to look through.
const SLOWER = 4;
const SPARE = 5;

// A database of its own, as the tests have one. Whatever else is on that server stays as it is.
const DATABASE = "relay_test_load";

const { DATABASE_URL: server = "" } = process.env;
const url = new URL(server);

url.pathname = `/${DATABASE}`;

const admin = connect(server, { max: 1, onnotice: () => {} });
const sql = connect(url.href, { max: 20, onnotice: () => {} });
const input = z.object({ id: z.number(), lane: z.string() });
const unique = { by: ({ id }) => `${id}`, until: "forever" };
const lane = { by: ({ lane: name }) => name, atOnce: 2 };

const relay = new Relay({
  store: postgres({ sql }),
  jobs: {
    // In as many lanes as there are albums.
    photos: job({ input, unique, lane }),
    // One customer has nearly all of it.
    imports: job({ input, unique, lane }),
    mails: job({ input, unique }),
    // Due tomorrow, so a worker has to look past all of them.
    reminders: job({ input, unique }),
  },
});

const names = Object.keys(relay.jobs);

const print = (line) => {
  process.stdout.write(`${line}\n`);
};

const failures = [];

const SHARES = {
  photos: (id) => ({ id, lane: `album ${id % 40_000}` }),
  imports: (id) => ({ id, lane: id % 500 === 0 ? `small ${id}` : "big" }),
  mails: (id) => ({ id, lane: "" }),
  reminders: (id) => ({ id, lane: "" }),
};

/** Orders this many through the library, as an app does it. */
const fill = async (count) => {
  const start = performance.now();
  const size = Math.min(5000, count / 20);

  const batches = Array.from(
    { length: Math.ceil(count / size) },
    (_, index) => index * size,
  );

  const order = async () => {
    for (
      let first = batches.pop();
      first !== undefined;
      first = batches.pop()
    ) {
      const name = names[(first / size) % names.length];
      const last = Math.min(first + size, count);

      const inputs = Array.from({ length: last - first }, (_, index) =>
        SHARES[name](first + index),
      );

      await relay.jobs[name].many(
        inputs,
        name === "reminders" ? { tx: "none", in: "1d" } : { tx: "none" },
      );
    }
  };

  await Promise.all(Array.from({ length: 8 }, order));

  return Math.round(count / ((performance.now() - start) / 1000));
};

const measure = async (ask, times = 100) => {
  const took = [];

  for (let index = 0; index < times; index += 1) {
    const start = performance.now();

    await ask(index);
    took.push(performance.now() - start);
  }

  took.sort((a, b) => a - b);

  return { median: took[Math.floor(times / 2)], worst: took.at(-1) };
};

const store = postgres({ sql });
const from = { next: 1e9 };

/** What is asked again and again while an app runs. What it takes is given back. */
const askAll = async () => {
  const take = (task, perLane) => async () => {
    const { taken } = await store.take({
      ...{ task, limit: 10, lease: 60_000, most: 5, perLane },
    });

    await Promise.all(
      taken.map((one) =>
        store.end(
          one,
          { kind: "WAITING", in: 0, reason: "", isTryBack: true },
          null,
        ),
      ),
    );
  };

  from.next += 1000;

  return {
    "order one": await measure((index) =>
      relay.jobs.mails({ id: from.next + index, lane: "" }, { tx: "none" }),
    ),
    "order one again": await measure(() =>
      relay.jobs.photos({ id: 0, lane: "album 0" }, { tx: "none" }),
    ),
    "what is due": await measure(() => store.due(names)),
    "take 10, no lanes": await measure(take("mails", null)),
    "take 10, many lanes": await measure(take("photos", 2)),
    "take 10, one big lane": await measure(take("imports", 2)),
    "take 10, all later": await measure(take("reminders", null)),
  };
};

const show = ({ median, worst }) =>
  `${median.toFixed(1).padStart(7)} ${worst.toFixed(1).padStart(8)}`;

/** Four workers for a while. Each job writes one row in `finish`, and no job may write two. */
const work = async () => {
  const write = ({ id }, { finish }) =>
    finish((tx) => tx`insert into written ${tx({ id })}`);

  const workers = Array.from({ length: 4 }, () =>
    relay.worker(Object.fromEntries(names.map((name) => [name, write]))),
  );

  const start = performance.now();

  for (const worker of workers) {
    worker.start({ atOnce: 10 });
  }

  await setTimeout(WORK_FOR);
  await Promise.all(workers.map(({ stop }) => stop()));

  const seconds = (performance.now() - start) / 1000;

  const [{ rows, ids, done }] = await sql`
    select count(*)::int as rows, count(distinct id)::int as ids,
      (select count(*)::int from jobs where state = 'DONE') as done
    from written`;

  if (rows !== ids || rows !== done || rows === 0) {
    failures.push(
      `${done} jobs are done, and wrote ${rows} rows for ${ids} of them`,
    );
  }

  return `${rows} jobs in ${seconds.toFixed(0)} s, ${Math.round(rows / seconds)} a second, each written once`;
};

try {
  await admin`drop database if exists ${admin(DATABASE)} with (force)`;
  await admin`create database ${admin(DATABASE)}`;
  await sql.unsafe(schema);
  await sql`create table written (id bigint not null)`;

  await fill(FEW);

  const few = await askAll();

  await sql`truncate jobs restart identity`;

  const rate = await fill(MANY);
  const [{ waiting }] = await sql`select count(*)::int as waiting from jobs`;
  const many = await askAll();

  if (waiting !== MANY) {
    failures.push(`${waiting} jobs waited, and not ${MANY}`);
  }

  print(`${waiting} jobs wait. They were ordered at ${rate} a second.\n`);
  print(`milliseconds${" ".repeat(18)}median    worst   median    worst`);
  print(`${" ".repeat(30)}${`${FEW} wait`.padEnd(18)}${MANY} wait`);

  for (const [name, now] of Object.entries(many)) {
    const before = few[name];

    print(`${name.padEnd(28)}${show(before)}  ${show(now)}`);

    if (now.median > before.median * SLOWER + SPARE) {
      failures.push(
        `${name} takes ${now.median.toFixed(1)} ms instead of ${before.median.toFixed(1)} ms`,
      );
    }
  }

  print(`\n${await work()}`);
} finally {
  await sql.end();
  await admin`drop database if exists ${admin(DATABASE)} with (force)`;
  await admin.end();
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
