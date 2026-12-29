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
  dock: ["packages/dock"],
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

  if (file.startsWith("packages/dock")) {
    return TESTS.dock;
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

/** The tests of this file, and the first one that failed. */
const runTests = (bug, words = []) => {
  const { status, error, ...printed } = spawnSync(
    "node_modules/.bin/vitest",
    ["run", "--reporter=default", ...words, ...findTests(bug)],
    {
      cwd: copy,
      encoding: "utf8",
      // A test that failed may leave a transaction open, and to close its client then takes as long as a hook may.
      timeout: 600_000,
      env: { ...process.env, PBT_FAILURE_DIR: path.join(copy, "failures") },
    },
  );

  // On GitHub, Vitest prints in colours, and no line begins with what it seems to begin with.
  const stdout = stripVTControlCharacters(printed.stdout ?? "");
  const stderr = stripVTControlCharacters(printed.stderr ?? "");

  for (const [, file] of stdout.matchAll(
    /^ ✓ *\|?\w*\|? *(\S+\.test\.ts .*ms)$/gm,
  )) {
    console.log(`FILE part ${part} ${file}`);
  }

  const [, failed] = /(?:FAIL|×)\s+(.*)/.exec(stdout) ?? [];

  // Only a test that ran and failed has noticed something. A server that is away or a file that does not load has not.
  if (failed !== undefined && /^\s*Tests\s.*\d failed/m.test(stdout)) {
    return { kind: "FAILED", by: failed.trim().slice(0, 150) };
  }

  if (status === 0 && /^\s*Tests\s.*\d passed/m.test(stdout)) {
    return { kind: "PASSED" };
  }

  // When the time is over, the files that are done stand here, and the one that hangs is missing.
  if (error !== undefined) {
    return {
      kind: "BROKEN",
      said: `${error.message}\n${stdout.slice(-2_000)}`,
    };
  }

  return { kind: "BROKEN", said: `${stdout}\n${stderr}`.trim().slice(-600) };
};

/** Stops at the first test that fails. Now and then Vitest stops before that one has said its name, and its summary knows only those that passed. So a whole run has the last word. */
const runUntilFailure = (bug) => {
  const answer = runTests(bug, ["--bail=1"]);

  if (answer.kind === "FAILED") {
    return answer;
  }

  return runTests(bug);
};

const missed = [];

// Without a bug they have to pass, or a failure says nothing about the bug.
for (const tests of new Set(mine.map(findTests))) {
  const began = Date.now();
  const answer = runTests(mine.find((bug) => findTests(bug) === tests));

  console.log(
    `ROUND part ${part} ${Object.keys(TESTS).find((key) => TESTS[key] === tests)} ${answer.kind} ${((Date.now() - began) / 1000).toFixed(1)}`,
  );

  if (answer.kind !== "PASSED") {
    console.error(`${tests.join(" ")} fails without a bug, too.`, answer);
    rmSync(copy, { recursive: true, force: true });
    process.exit(1);
  }
}

rmSync(copy, { recursive: true, force: true });
process.exit(0);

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

  const answer = runUntilFailure(bug);

  writeFileSync(target, source);

  if (answer.kind === "FAILED") {
    console.log(`noticed ${name}\n          by ${answer.by}`);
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

if (missed.length > 0) {
  console.error(missed.join("\n"));
  process.exit(1);
}
