import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// models/Lease.tla says who may end a job, and how often its rows are saved. TLC goes through every order of events in it. The whole model has to hold, and each config that turns a rule off has to break the invariant it names, or the rule would not be needed. It needs Java, and downloads the TLA+ tools once into .artifacts, checked against a pinned SHA-256.

const workspace = fileURLToPath(new URL("..", import.meta.url));
const models = path.join(workspace, "models");
const cache = path.join(workspace, ".artifacts", "tla");
const version = "1.7.4";
const jarUrl = `https://github.com/tlaplus/tlaplus/releases/download/v${version}/tla2tools.jar`;

const jarSha256 =
  "936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88";

const jar = path.join(cache, `tla2tools-${version}.jar`);

const checks = [
  { config: "Lease.cfg", breaks: null },
  { config: "SavedOnceWithoutTurn.cfg", breaks: null },
  { config: "WithoutTurn.cfg", breaks: "NotRobbed" },
  { config: "WithoutState.cfg", breaks: "Once" },
  { config: "WithoutLock.cfg", breaks: "Once" },
  { config: "WithoutOneCommit.cfg", breaks: "Once" },
];

const fail = (message) => {
  process.stderr.write(`${message}\n`);
  process.exit(1);
};

const getHash = (file) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

// curl honours the proxy settings of the machine, which fetch in Node does not.
const download = () => {
  mkdirSync(cache, { recursive: true });

  const part = `${jar}.part`;

  const curl = spawnSync("curl", ["-sSfL", "-o", part, jarUrl], {
    stdio: "inherit",
  });

  if (curl.status !== 0) {
    fail(`Could not download the TLA+ tools from ${jarUrl}.`);
  }

  const found = getHash(part);

  if (found !== jarSha256) {
    fail(
      `The TLA+ tools at ${jarUrl} have SHA-256 ${found}, not ${jarSha256}. ${part} is kept for a look.`,
    );
  }

  renameSync(part, jar);
};

if (spawnSync("java", ["-version"], { stdio: "ignore" }).status !== 0) {
  fail("The model check needs Java 11 or newer on the PATH.");
}

if (!existsSync(jar)) {
  download();
}

if (getHash(jar) !== jarSha256) {
  fail(
    `${jar} is not the TLA+ tools ${version}. Delete it to download it again.`,
  );
}

const tlc = (config) =>
  spawnSync(
    "java",
    [
      "-XX:+UseParallelGC",
      "-cp",
      jar,
      "tlc2.TLC",
      "-workers",
      "auto",
      // A job that is done and has no handler left is the end, and no deadlock.
      "-deadlock",
      "-cleanup",
      "-metadir",
      path.join(cache, "states", config),
      "-config",
      config,
      "Lease.tla",
    ],
    { cwd: models, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );

// The last count TLC prints, once its queue is empty; the ones before it are progress. TLC groups only large ones.
const countStates = (output) => {
  const found = /([\d,]+) distinct states found, 0 states left on queue/u.exec(
    output,
  )?.[1];

  return found === undefined
    ? "?"
    : Number.parseInt(found.replaceAll(",", ""), 10).toLocaleString("en-US");
};

const countSteps = (output) => output.match(/^State \d+:/gmu)?.length ?? 0;

let failed = 0;

for (const { config, breaks } of checks) {
  const started = Date.now();
  const run = tlc(config);
  const output = `${run.stdout}${run.stderr}`;
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  const held = output.includes("No error has been found.");

  const broke =
    breaks !== null && output.includes(`Invariant ${breaks} is violated.`);

  if (breaks === null && held) {
    process.stdout.write(
      `ok   ${config}: holds over ${countStates(output)} distinct states (${seconds} s)\n`,
    );
    continue;
  }

  if (broke) {
    process.stdout.write(
      `ok   ${config}: ${breaks} breaks in ${String(countSteps(output))} steps (${seconds} s)\n`,
    );
    continue;
  }

  failed += 1;
  process.stdout.write(
    `FAIL ${config}: expected ${breaks === null ? "it to hold" : `${breaks} to break`}\n${output.split("\n").slice(-40).join("\n")}\n`,
  );
}

if (failed > 0) {
  fail(`${String(failed)} of ${String(checks.length)} model checks failed.`);
}
