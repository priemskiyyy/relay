import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";
import { workspace } from "./packages.mjs";

// The checks of one step run together. The packages are built first, because they read the types of each other. The tests need the machine for themselves, because some of them measure time.
const STEPS = [
  ["build"],
  ["lint:prettier", "lint:typescript", "lint:words", "test:docs"],
  ["test:unit"],
  ["test:proofs"],
  ["test:outage"],
  ["lint:eslint", "test:contracts", "test:any"],
  ["test:lint"],
  ["test:package"],
];

const run = (name) =>
  new Promise((resolve) => {
    const start = performance.now();
    const output = [];
    const child = spawn("pnpm", ["--silent", "run", name], { cwd: workspace });

    child.stdout.on("data", (chunk) => output.push(chunk));
    child.stderr.on("data", (chunk) => output.push(chunk));
    child.on("close", (code) => {
      const seconds = ((performance.now() - start) / 1000).toFixed(1);
      const lines = Buffer.concat(output).toString().trimEnd().split("\n");

      if (code === 0) {
        console.log(`ok     ${name} (${seconds}s) ${lines.at(-1)}`);
      } else {
        console.log(`FAILED ${name} (${seconds}s)\n${lines.join("\n")}`);
      }

      resolve(code === 0);
    });
  });

const answers = [];

for (const names of STEPS) {
  answers.push(...(await Promise.all(names.map(run))));
}

if (answers.includes(false)) {
  process.exit(1);
}

console.log(`\nAll ${answers.length} checks passed.`);
