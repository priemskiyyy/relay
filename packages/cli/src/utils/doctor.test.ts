import { schema } from "@priemskiyyy/relay-postgres";
import { openShop } from "src/testing/openShop.fixture";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";

const { relay, sql, type, ask, work } = await openShop("doctor");
const { mails, photos } = relay.jobs;
const none: { tx: "none" } = { tx: "none" };

/** Every version of PostgreSQL that runs the tests is a good one. */
const examine = async () => {
  const lines = await type(["doctor"]);

  return lines.map((line) =>
    line.replace(/PostgreSQL \d\S*/, "PostgreSQL 16.4"),
  );
};

const TABLE = "ok     PostgreSQL 16.4 has the table `jobs` with its 3 indexes";

const aText: unknown = expect.any(String);
const aNumber: unknown = expect.any(Number);

const saying = (part: string): unknown => expect.stringContaining(part);

beforeAll(() => () => sql.end());

beforeEach(async () => {
  await sql.unsafe("drop table if exists jobs cascade");
  await sql.unsafe(schema);
  // A worker plans the next run of a schedule.
  await work(async () => {});
});

test("all is well", async () => {
  await mails.note({ to: "ada" }, none);

  expect(await examine()).toEqual([
    TABLE,
    "ok     3 waiting, 1 of them due, 0 running",
    "ends with 0",
  ]);
});

test("nobody does the work", async () => {
  await mails.note.many([{ to: "ada" }, { to: "bob" }], none);
  await sql`update jobs set run_at = now() - interval '41 minutes' where task = 'mails.note'`;

  expect(await examine()).toEqual([
    TABLE,
    "ok     4 waiting, 2 of them due, 0 running",
    "LATE   mails.note: 2 due, the first 41 minutes ago, and nobody works on them. Does a machine do `mails`?",
    "ends with 1",
  ]);
});

test("a long queue is no trouble while somebody works on it", async () => {
  await mails.note.many([{ to: "ada" }, { to: "bob" }], none);
  await sql`update jobs set run_at = now() - interval '41 minutes' where task = 'mails.note'`;
  await sql`update jobs set state = 'RUNNING', leased_until = now() + interval '1 minute' where id = (select id from jobs order by id desc limit 1)`;

  expect(await examine()).toEqual([
    TABLE,
    "ok     3 waiting, 1 of them due, 1 running",
    "ends with 0",
  ]);
});

test("a worker is gone, and nobody takes over", async () => {
  await mails.note({ to: "ada" }, none);
  await sql`update jobs set state = 'RUNNING', leased_until = now() - interval '2 hours' where task = 'mails.note'`;

  expect(await examine()).toEqual([
    TABLE,
    "ok     3 waiting, 1 of them due, 0 running",
    "LATE   mails.note: 1 due, the first 2 hours ago, and nobody works on them. Does a machine do `mails`?",
    "ends with 1",
  ]);
});

test("between two jobs nothing runs for a moment, and that is no trouble", async () => {
  await mails.note.many([{ to: "ada" }, { to: "bob" }], none);
  await sql`update jobs set run_at = now() - interval '41 minutes' where task = 'mails.note'`;
  await sql`update jobs set state = 'DONE', ended_at = now() - interval '50 seconds' where id = (select id from jobs order by id desc limit 1)`;

  expect(await examine()).toEqual([
    TABLE,
    "ok     3 waiting, 1 of them due, 0 running",
    "ends with 0",
  ]);

  await sql`update jobs set ended_at = now() - interval '70 seconds' where state = 'DONE'`;

  expect((await examine()).at(-1)).toBe("ends with 1");
});

test("a job that nobody knows, and whose worker is gone", async () => {
  await sql`insert into jobs (task, input, state, leased_until) values (${"mails.\u001B[2J"}, '{}', 'RUNNING', now() - interval '3 hours')`;

  expect(await relay.orphans()).toHaveLength(1);
  expect(await examine()).toEqual([
    TABLE,
    "ok     3 waiting, 1 of them due, 0 running",
    'ORPHAN mails. [2J: 1 waiting, 0 running, 0 failed, and no job has this name. Was it renamed? Write `was: ["mails. [2J"]`. Was it removed? Delete its rows',
    "ends with 1",
  ]);
});

describe("rows of before that PostgreSQL has not cleared away", () => {
  const REMAINS = 100_001;

  const leaveRows = (count: number) =>
    sql.begin(async (tx) => {
      await tx`alter table jobs set (autovacuum_enabled = false)`;
      await tx`insert into jobs (task, input) select 'mails.note', '{}' from generate_series(1, ${count}::int)`;
      await tx`delete from jobs where task = 'mails.note'`;
      await tx`select pg_stat_force_next_flush()`;
    });

  const start = [TABLE, "ok     2 waiting, 0 of them due, 0 running"];

  test("a few are always there", async () => {
    await leaveRows(1_000);

    expect(await examine()).toEqual([...start, "ends with 0"]);
  });

  test("many, and nobody is seen who needs them", async () => {
    await leaveRows(REMAINS);

    expect(await examine()).toEqual([
      ...start,
      "note   100,001 rows of before are still in the table, and each look for work reads past them. PostgreSQL clears them away when no transaction needs them any more. None is seen here, so if they stay, look for a replication slot that nobody reads, or for autovacuum that is off",
      "ends with 0",
    ]);
  });

  test("many, and a transaction that somebody forgot", async () => {
    const forgotten = await sql.reserve();

    try {
      await forgotten`set application_name = 'nightly'`;
      await forgotten`begin`;
      await forgotten`select pg_current_xact_id()::text as id`;
      await leaveRows(REMAINS);

      const lines = await examine();

      expect(
        lines.map((line) => line.replace(/\d+ seconds?/, "3 hours")),
      ).toEqual([
        ...start,
        expect.stringMatching(
          /^note {3}100,001 rows of before .* The oldest one is open for 3 hours: nightly, pid \d+$/,
        ),
        "ends with 0",
      ]);
    } finally {
      await forgotten`rollback`;
      forgotten.release();
    }
  });
});

test("a schedule without a plan", async () => {
  await sql`delete from jobs`;

  expect(await examine()).toEqual([
    TABLE,
    "ok     0 waiting, 0 of them due, 0 running",
    "LATE   mails.digest: no next run is planned. Does a machine do `mails`?",
    "LATE   webhooks.again: no next run is planned. Does a machine do `webhooks`?",
    "ends with 1",
  ]);
});

test("what failed, also under a name of before", async () => {
  await mails.letter.many([{ to: "ada" }, { to: "bob" }], none);
  await sql`update jobs set state = 'STOPPED', reason = 'gone', ended_at = now() where task = 'mails.letter'`;
  await sql`update jobs set task = 'mails.hello' where key = 'bob'`;

  expect(await examine()).toEqual([
    TABLE,
    "ok     2 waiting, 0 of them due, 0 running",
    "FAILED mails.letter: 2 failed for good. `relay replay mails.letter` shows why",
    "ends with 1",
  ]);
});

test("a job that nobody knows", async () => {
  await photos.resize.many([{ album: "a" }, { album: "b" }], none);
  await sql`update jobs set task = 'photos.shrink' where task = 'photos.resize'`;
  await sql`update jobs set state = 'DONE', task = 'photos.old', ended_at = now() where lane = 'b'`;

  expect(await examine()).toEqual([
    TABLE,
    "ok     3 waiting, 1 of them due, 0 running",
    'ORPHAN photos.shrink: 1 waiting, 0 running, 0 failed, and no job has this name. Was it renamed? Write `was: ["photos.shrink"]`. Was it removed? Delete its rows',
    "ends with 1",
  ]);
});

test("the jobs of a part whose name has changed", async () => {
  await sql`insert into jobs (task, input, run_at) values ('hooks.follow', '{}', now() + interval '1 hour'), ('hooks.missed', '{}', now() + interval '1 hour')`;

  expect(await examine()).toEqual([
    TABLE,
    "ok     4 waiting, 0 of them due, 0 running",
    'ORPHAN hooks.follow: 1 waiting, 0 running, 0 failed, and no job has this name. If `webhooks` was called `hooks` before, write `was: ["hooks"]` in its options, and that is for all its jobs. Was it removed? Delete its rows',
    'ORPHAN hooks.missed: 1 waiting, 0 running, 0 failed, and no job has this name. If `webhooks` was called `hooks` before, write `was: ["hooks"]` in its options, and that is for all its jobs. Was it removed? Delete its rows',
    "ends with 1",
  ]);
});

test("what `forget` would remove, and nothing else", async () => {
  await mails.note.many([{ to: "ada" }, { to: "bob" }], none);
  await mails.letter({ to: "ada" }, none);
  await relay.jobs.webhooks.stripe(new Request("https://a.test"));
  await work(async () => {});
  await sql`update jobs set ended_at = now() - interval '31 days'`;
  // Its time as a duplicate is not over yet.
  await sql`insert into jobs (task, key, until, input, state, ended_at) values ('webhooks', 'a', '3000000000', '{}', 'DONE', now() - interval '31 days')`;

  expect(await examine()).toEqual([
    TABLE,
    "ok     2 waiting, 0 of them due, 0 running",
    'note   2 done for more than 30 days. `relay.forget({ after: "30d" })` removes them',
    "ends with 0",
  ]);

  expect(await relay.forget({ after: "30d" })).toBe(2);
});

test("there is no table", async () => {
  await sql.unsafe("drop table jobs");

  expect(await examine()).toEqual([
    "TABLE  PostgreSQL 16.4 has no table `jobs` here. Run `schema` of @priemskiyyy/relay-postgres.",
    "ends with 1",
  ]);
});

test("the table of somebody else", async () => {
  await sql.unsafe("drop table jobs");
  await sql.unsafe("create table jobs (id int, title text)");

  const [first, ...rest] = await examine();

  expect(first).toBe(
    "TABLE  the column `task` is missing. So this is not the table of `schema`.",
  );
  expect(rest).toHaveLength(15);
  expect(rest.at(-1)).toBe("ends with 1");
});

test("each index and each column is missed", async () => {
  const columns = await sql<{ name: string }[]>`
    select attname as name from pg_attribute
    where attrelid = 'jobs'::regclass and attnum > 0`;

  expect(columns).toHaveLength(13);

  for (const { name } of columns) {
    await sql.unsafe(`alter table jobs rename column ${name} to other`);

    expect(await examine()).toEqual([
      `TABLE  the column \`${name}\` is missing. So this is not the table of \`schema\`.`,
      "ends with 1",
    ]);

    await sql.unsafe(`alter table jobs rename column other to ${name}`);
  }

  for (const name of ["jobs_due", "jobs_time", "jobs_running"]) {
    await sql.unsafe(`drop index ${name}`);

    expect(await examine()).toEqual([
      `TABLE  the index \`${name}\` is missing. Run \`schema\` of @priemskiyyy/relay-postgres again. If the index is there and not valid, drop it first.`,
      "ok     2 waiting, 0 of them due, 0 running",
      "ends with 1",
    ]);

    await sql.unsafe(schema);
  }
});

const counts = "ok     2 waiting, 0 of them due, 0 running";

test("without its unique index, a table takes no order", async () => {
  const unique =
    "TABLE  the unique index over just `task` and `key` is missing, so no order can be written. Run: alter table jobs add unique (task, key)";

  const name = "jobs_task_key_key";

  await sql.unsafe(`alter table jobs drop constraint ${name}`);
  expect(await examine()).toEqual([unique, counts, "ends with 1"]);

  // None of these keeps a key away from another in the way that an order asks for.
  for (const other of [
    "(task, key, lane)",
    "(task)",
    "(task, lower(key))",
    "(task, key, lower(lane))",
    "(task, key) where key <> ''",
    "(task, key) nulls not distinct",
  ]) {
    await sql.unsafe(`create unique index ${name} on jobs ${other}`);
    expect(await examine()).toEqual([unique, counts, "ends with 1"]);
    await sql.unsafe(`drop index ${name}`);
  }

  await sql.unsafe("alter table jobs add unique (task, key) deferrable");
  expect(await examine()).toEqual([unique, counts, "ends with 1"]);
  await sql.unsafe(`alter table jobs drop constraint ${name}`);

  for (const other of ["(key, task)", "(task, key) include (id)"]) {
    await sql.unsafe(`create unique index other on jobs ${other}`);
    expect(await examine()).toEqual([TABLE, counts, "ends with 0"]);
    await mails.note({ to: "ada" }, none);
    await sql`delete from jobs where task = 'mails.note'`;
    await sql.unsafe("drop index other");
  }
});

test("a column that no order fills needs a default", async () => {
  const toLine = (name: string) =>
    `TABLE  the column \`${name}\` takes no empty value and has no default, so no order can be written. Give it one.`;

  await sql.unsafe("alter table jobs alter state drop default");
  await sql.unsafe("alter table jobs add tenant text not null default ''");
  await sql.unsafe(
    "alter table jobs add place int generated always as identity",
  );
  await sql.unsafe("alter table jobs alter tenant drop default");

  expect(await examine()).toEqual([
    toLine("state"),
    toLine("tenant"),
    counts,
    "ends with 1",
  ]);

  await sql.unsafe(`create function fill() returns trigger language plpgsql
    as 'begin new.state = ''WAITING''; new.tenant = ''a''; return new; end'`);
  await sql.unsafe(
    "create trigger fill before insert on jobs for each row execute function fill()",
  );

  const answer = await examine();

  await mails.note({ to: "ada" }, none);
  await sql.unsafe("drop function fill cascade");
  expect(answer).toEqual([TABLE, counts, "ends with 0"]);
});

test("ids that nothing counts, and a key that has to be there", async () => {
  await sql.unsafe("drop sequence jobs_id_seq cascade");
  await sql.unsafe("update jobs set key = 'a' where key is null");
  await sql.unsafe("alter table jobs alter key set not null");

  expect(await examine()).toEqual([
    "TABLE  the sequence `jobs_id_seq` is missing, so no order can be written. Run `schema` of @priemskiyyy/relay-postgres again.",
    "TABLE  the column `key` takes no empty value, so a job without `unique` cannot be ordered. Run: alter table jobs alter key drop not null",
    counts,
    "ends with 1",
  ]);

  await sql.unsafe("alter table jobs alter key drop not null");
  await sql.unsafe(schema);
  await mails.note({ to: "ada" }, none);

  expect(await examine()).toContain(TABLE);
});

test("a table of before, whose ids were numbers", async () => {
  await sql.unsafe("drop table jobs cascade");
  await sql.unsafe(
    schema.replace(
      /id uuid primary key default .*,/,
      "id bigint generated always as identity primary key,",
    ),
  );

  await expect(mails.note({ to: "ada" }, none)).rejects.toThrow("uuid");
  expect(await examine()).toEqual([
    "TABLE  the column `id` is `bigint` and not `uuid`, so no order can be written. It is `uuid` in `schema`.",
    "ok     0 waiting, 0 of them due, 0 running",
    "LATE   mails.digest: no next run is planned. Does a machine do `mails`?",
    "LATE   webhooks.again: no next run is planned. Does a machine do `webhooks`?",
    "ends with 1",
  ]);
});

test("it takes no other words", async () => {
  expect(await type(["doctor", "mails"])).toEqual([
    expect.stringContaining("Unexpected argument 'mails'"),
    "ends with 2",
  ]);
});

test("a database whose transactions are too strict", async () => {
  for (const [name, isolation, code] of [
    ["repeatable", "repeatable read", 1],
    ["serializable", "serializable", 1],
    ["uncommitted", "read uncommitted", 0],
  ] satisfies [string, string, number][]) {
    const strict = await openShop(name, { isolation });

    await strict.work(async () => {});

    const lines = await strict.type(["doctor"]);

    await strict.sql.end();

    expect(lines.at(-1)).toBe(`ends with ${code}`);
    expect(lines.filter((line) => line.startsWith("LEVEL"))).toEqual(
      Array.from(
        { length: code },
        () =>
          `LEVEL  a transaction is \`${isolation}\` here, and Relay expects \`read committed\`. Without it, questions that meet end with \`could not serialize access\``,
      ),
    );
  }
});

test("a program reads the same, with the numbers of every job", async () => {
  await mails.note.many([{ to: "ada" }, { to: "bob" }], none);
  await sql`update jobs set run_at = now() - interval '41 minutes' where task = 'mails.note'`;
  await sql`insert into jobs (task, input, state, reason, ended_at) values ('mails.gone', '{}', 'STOPPED', 'no', now() - interval '1 day')`;

  const nothing = { waiting: 0, due: 0, late: 0, running: 0, failed: 0 };

  const numbers: unknown = expect.objectContaining({
    "mails.letter": nothing,
    "mails.digest": { ...nothing, waiting: 1 },
    "mails.note": {
      ...nothing,
      waiting: 2,
      due: 2,
      late: aNumber,
    },
    "mails.gone": { ...nothing, failed: 1 },
  });

  expect(await ask(["doctor"])).toEqual([
    {
      ok: false,
      findings: [
        { label: "ok", job: null, text: aText },
        {
          label: "ok",
          job: null,
          text: "4 waiting, 2 of them due, 0 running",
        },
        {
          label: "LATE",
          job: "mails.note",
          text: "mails.note: 2 due, the first 41 minutes ago, and nobody works on them. Does a machine do `mails`?",
        },
        {
          label: "ORPHAN",
          job: "mails.gone",
          text: saying("no job has this name"),
        },
      ],
      jobs: numbers,
      next: [],
    },
    "ends with 1",
  ]);
});

test("a program reads that there is no table", async () => {
  await sql`drop table jobs`;

  expect(await ask(["doctor"])).toEqual([
    {
      ok: false,
      findings: [
        {
          label: "TABLE",
          job: null,
          text: saying("has no table"),
        },
      ],
      jobs: {},
      next: [],
    },
    "ends with 1",
  ]);
});
