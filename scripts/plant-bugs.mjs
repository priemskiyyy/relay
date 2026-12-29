import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { BUGS } from "./bugs.mjs";
import { workspace } from "./packages.mjs";

// Tests that pass say little when they would pass anyway. This plants one bug after the other in a copy of the workspace, and each of them has to be noticed.
//
//   pnpm test:bugs              all of them
//   pnpm test:bugs leaseJobs    those with this in the name of their file, or in their own

const WORKERS = 3;

// Which test noticed a bug the last time. It is only asked first, and has to notice it again. When it does not, all tests of its file run as if nobody were named, which takes many times as long. The CI only reads it. Whoever writes it looks that it names no test with a random seed, because such a test may not notice the bug again.
const MEMORY = path.join(workspace, "scripts/noticed.json");

const readList = (file) =>
  existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};

/** What one part writes for the first process, because all of them share the list. */
const findNotes = (run, part) =>
  path.join(workspace, ".artifacts", `noticed-${run}-${part}.json`);

// For a test that hangs. The slowest group takes up to 148 seconds on a slow runner of GitHub, and a test that failed may add its own 30 and the 60 of a hook.
const LIMIT_IN_SECONDS = 300;

const [mode, ...rest] = process.argv.slice(2);

const TESTS = {
  core: ["packages/core", "proofs/src/life"],
  postgres: [
    "packages/postgres/src/utils/postgres.test.ts",
    "packages/postgres/src/utils/internal",
    "proofs/src/histories",
  ],
  clients: [
    "packages/postgres/src/utils/pg.test.ts",
    "packages/postgres/src/utils/drizzle.test.ts",
    "packages/postgres/src/utils/kysely.test.ts",
    "examples/prisma/src",
    "packages/postgres/src/utils/internal",
  ],
  // Over real clients, whose connections and locks nobody can fake.
  simulation: ["packages/core/src/testing", "packages/postgres/src/testing"],
  effect: ["packages/effect"],
  cli: ["packages/cli"],
};

const isWanted = ({ file, name }) =>
  mode === undefined || file.includes(mode) || name.includes(mode);

if (mode !== "--part") {
  const wanted = BUGS.filter(isWanted);

  if (wanted.length === 0) {
    console.error(`No bug has "${mode}" in its name.`);
    process.exit(2);
  }

  const parts = Array.from({ length: WORKERS }, (_, part) =>
    spawn(
      "node",
      [
        ...["scripts/with-postgres.mjs", "node", "scripts/plant-bugs.mjs"],
        // With the number of this run, so that two of them do not share a copy.
        ...["--part", `${part}`, `${process.pid}`],
        JSON.stringify(wanted),
      ],
      {
        cwd: workspace,
        stdio: "inherit",
        // Each part has a server of its own. On one server they would drop the databases of each other, and tests that fail for that would look like bugs that were noticed.
        env: { ...process.env, DATABASE_URL: "" },
      },
    ),
  );

  const codes = await Promise.all(
    parts.map(
      (part) =>
        new Promise((resolve) => {
          part.on("close", resolve);
        }),
    ),
  );

  const before = readList(MEMORY);
  const after = { ...before };

  for (const part of parts.keys()) {
    const notes = findNotes(process.pid, part);

    Object.assign(after, readList(notes));
    rmSync(notes, { force: true });
  }

  const old = wanted.filter(({ name }) => after[name] !== before[name]);

  if (old.length > 0) {
    console.log(
      `scripts/noticed.json is old for ${old.length} of them, so their tests ran in full. \`pnpm test:bugs\` writes it again, but never where CI is set.`,
    );
  }

  if (process.env.CI === undefined) {
    // In the order of the bugs, and without those that are gone.
    const list = BUGS.flatMap(({ name }) =>
      after[name] === undefined ? [] : [[name, after[name]]],
    );

    writeFileSync(
      MEMORY,
      `${JSON.stringify(Object.fromEntries(list), null, 2)}\n`,
    );
  }

  if (codes.some((code) => code !== 0)) {
    console.error("Some bugs were not noticed.");
    process.exit(1);
  }

  console.log(`All ${wanted.length} planted bugs were noticed.`);
  process.exit(0);
}

const [part, run, list] = rest;
const copy = path.join(workspace, ".artifacts", `bugs-${run}-${part}`);

const mine = JSON.parse(list).filter(
  (_, index) => index % WORKERS === Number.parseInt(part, 10),
);

rmSync(copy, { recursive: true, force: true });
mkdirSync(copy, { recursive: true });

for (const name of [
  "packages",
  "proofs",
  "examples",
  "package.json",
  "tsconfig.json",
  "scripts",
  "vitest.config.ts",
]) {
  // The links inside point at other folders of the workspace, and so do they in the copy.
  cpSync(path.join(workspace, name), path.join(copy, name), {
    recursive: true,
    verbatimSymlinks: true,
    filter: (file) => !/\/dist$/.test(file),
  });
}

symlinkSync(
  path.join(workspace, "node_modules"),
  path.join(copy, "node_modules"),
);

const findTests = ({ file, tests }) => {
  if (tests !== undefined) {
    return TESTS[tests];
  }

  if (file.startsWith("packages/core")) {
    return TESTS.core;
  }

  if (file.startsWith("packages/cli")) {
    return TESTS.cli;
  }

  if (file.startsWith("packages/effect")) {
    return TESTS.effect;
  }

  if (
    /\/(?:assertUsable|closeConnection)\.ts$/.test(file) ||
    /^packages\/postgres\/src\/utils\/\w+\.ts$/.test(file)
  ) {
    return TESTS.clients;
  }

  return TESTS.postgres;
};

/** The tests of this file or those that you say, and the first one that failed. */
const runTests = (tests, words = []) => {
  const { status, error, ...printed } = spawnSync(
    "node_modules/.bin/vitest",
    ["run", "--reporter=default", ...words, ...tests],
    {
      cwd: copy,
      encoding: "utf8",
      timeout: LIMIT_IN_SECONDS * 1_000,
      // A bug that breaks thousands of tests prints 11 MB, and Node ends a program after one.
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, PBT_FAILURE_DIR: path.join(copy, "failures") },
    },
  );

  // On GitHub, Vitest prints in colours, and no line begins with what it seems to begin with.
  const stdout = stripVTControlCharacters(printed.stdout ?? "");
  const stderr = stripVTControlCharacters(printed.stderr ?? "");

  const [, failed] = /(?:FAIL|×)\s+(.*)/.exec(stdout) ?? [];

  // Only a test that ran and failed has noticed something. A server that is away or a file that does not load has not.
  if (failed !== undefined && /^\s*Tests\s.*\d failed/m.test(stdout)) {
    // Vitest says the file only here, and not where it says `×`. The name of its project stands before it, between bars only when there are no colours. A group whose end failed stands before the tests, and cannot be asked again.
    const [, test] =
      /Failed Tests[^]*?^ FAIL .*?(\S+\.test\.ts > .*)$/m.exec(stderr) ?? [];

    return { kind: "FAILED", by: test ?? failed.trim().slice(0, 150), test };
  }

  if (status === 0 && /^\s*Tests\s.*\d passed/m.test(stdout)) {
    return { kind: "PASSED" };
  }

  // The files that are done stand here, and the one that was too slow or hangs is missing.
  if (error?.code === "ETIMEDOUT") {
    return {
      kind: "BROKEN",
      said: `The tests were not over after ${LIMIT_IN_SECONDS} seconds.\n${stdout.slice(-2_000)}`,
    };
  }

  if (error !== undefined) {
    return { kind: "BROKEN", said: error.message };
  }

  return { kind: "BROKEN", said: `${stdout}\n${stderr}`.trim().slice(-600) };
};

/** Stops at the first test that fails. Now and then Vitest stops before that one has said its name, and its summary knows only those that passed. So a whole run has the last word. */
const runUntilFailure = (bug) => {
  const answer = runTests(findTests(bug), ["--bail=1"]);

  if (answer.kind === "FAILED") {
    return answer;
  }

  return runTests(findTests(bug));
};

/** Asks only the test of this name. */
const runTest = (test) => {
  const [file, ...names] = test.split(" > ");

  const words = names.map((name) =>
    name.replace(/[$()*+.?[\\\]^{|}]/g, "\\$&"),
  );

  // Vitest joins a group and its tests with a space, and a name may have a ">" of its own.
  return runTests([file], ["--testNamePattern", `^${words.join(" (?:> )?")}$`]);
};

const noticed = readList(MEMORY);

/** All tests passed before the first bug was planted. So when the one that is named fails now, it is because of the bug, and once is enough. */
const findWhoNotices = (bug) => {
  const test = noticed[bug.name];

  if (test === undefined) {
    console.log(
      `NEW     ${bug.name}\n          no test is named for it, so all its tests run`,
    );

    return runUntilFailure(bug);
  }

  const answer = runTest(test);

  if (answer.kind === "FAILED") {
    return answer;
  }

  console.log(
    `OLD     ${bug.name}\n          not noticed by ${test}, so all its tests run`,
  );

  return runUntilFailure(bug);
};

const missed = [];
const notes = {};

// Without a bug they have to pass, or a failure says nothing about the bug.
for (const tests of new Set(mine.map(findTests))) {
  const answer = runTests(tests);

  if (answer.kind !== "PASSED") {
    console.error(
      `${tests.join(" ")} does not pass without a bug either.`,
      answer,
    );
    rmSync(copy, { recursive: true, force: true });
    process.exit(1);
  }
}

for (const bug of mine) {
  const { file, find, plant, name } = bug;
  const target = path.join(copy, file);

  if (!existsSync(target)) {
    missed.push(`${file} is not there: ${name}`);
    continue;
  }

  const source = readFileSync(target, "utf8");

  if (source.split(find).length !== 2) {
    missed.push(`${file} does not have this exactly once: ${find}`);
    continue;
  }

  writeFileSync(
    target,
    source.replace(find, () => plant),
  );

  const answer = findWhoNotices(bug);

  writeFileSync(target, source);

  if (answer.kind === "FAILED") {
    console.log(`noticed ${name}\n          by ${answer.by}`);

    if (answer.test !== undefined) {
      notes[name] = answer.test;
    }

    continue;
  }

  if (answer.kind === "BROKEN") {
    missed.push(`No test failed, but this: ${name} (${file})\n${answer.said}`);
    console.log(`BROKEN  ${name}`);
    continue;
  }

  missed.push(`Nobody noticed: ${name} (${file})`);
  console.log(`MISSED  ${name}`);
}

rmSync(copy, { recursive: true, force: true });
writeFileSync(findNotes(run, part), JSON.stringify(notes));

if (missed.length > 0) {
  console.error(missed.join("\n"));
  process.exit(1);
}
