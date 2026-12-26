import { execFile } from "node:child_process";
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { workspace } from "../scripts/packages.mjs";
import { startPostgres } from "../scripts/startPostgres.mjs";

// What only the command of Prisma can say about `examples/prisma`. It brings 160 packages and an engine, so it is no dependency, and is put into .artifacts once.
//
// The client in `src/generated` has to be the one that it generates. And the next migration that it would write has to leave the table of Relay alone. Without the lines of the config that say so it has to drop it, or this would prove nothing.
//
//   node proofs/prisma.mjs             compare
//   node proofs/prisma.mjs --update    write the client again

const GENERATED = "src/generated/prisma";
const app = path.join(workspace, "examples", "prisma");
const run = promisify(execFile);
const isUpdate = process.argv.includes("--update");

const { dependencies } = JSON.parse(
  readFileSync(path.join(app, "package.json"), "utf8"),
);

const version = dependencies["@prisma/client"];
const copy = path.join(workspace, ".artifacts", `prisma-${version}`);
const command = path.join(copy, "node_modules", ".bin", "prisma");

if (!existsSync(command)) {
  mkdirSync(copy, { recursive: true });
  writeFileSync(path.join(copy, "package.json"), '{ "type": "module" }');

  await run(
    "npm",
    [
      ...["install", "--ignore-scripts", "--no-audit", "--no-fund"],
      ...[`prisma@${version}`, `@prisma/client@${version}`],
    ],
    { cwd: copy },
  );
}

for (const name of ["prisma", "src"]) {
  rmSync(path.join(copy, name), { recursive: true, force: true });
}

for (const name of ["prisma", "prisma.config.ts"]) {
  cpSync(path.join(app, name), path.join(copy, name), { recursive: true });
}

const server = await startPostgres();

const ask = async (...words) => {
  const { stdout } = await run(command, words, {
    cwd: copy,
    env: { ...process.env, DATABASE_URL: server.url },
  });

  return stdout;
};

const readClient = (root) =>
  Object.fromEntries(
    globSync(`${GENERATED}/**/*.ts`, { cwd: root })
      .toSorted()
      .map((file) => [file, readFileSync(path.join(root, file), "utf8")]),
  );

/** The migration that would come next, with this config. */
const readNext = (config) =>
  ask(
    ...["migrate", "diff", "--script", `--config=${config}`],
    ...["--from-config-datasource", "--to-schema=prisma/schema.prisma"],
  );

try {
  await ask("generate");

  if (isUpdate) {
    rmSync(path.join(app, GENERATED), { recursive: true, force: true });
    cpSync(path.join(copy, GENERATED), path.join(app, GENERATED), {
      recursive: true,
    });
  }

  const [mine, right] = [app, copy].map(readClient);

  if (Object.keys(right).length === 0) {
    throw new Error(`Prisma wrote nothing into ${GENERATED}.`);
  }

  if (JSON.stringify(mine) !== JSON.stringify(right)) {
    throw new Error(
      "The client in examples/prisma is another one than Prisma generates. `node proofs/prisma.mjs --update` writes it again.",
    );
  }

  await ask("migrate", "deploy");

  const careless = readFileSync(
    path.join(app, "prisma.config.ts"),
    "utf8",
  ).replaceAll(/^\s*(?:experimental|tables):.*$/gm, "");

  writeFileSync(path.join(copy, "careless.config.ts"), careless);

  const next = await readNext("prisma.config.ts");
  const wrong = await readNext("careless.config.ts");

  if (!next.includes("This is an empty migration.")) {
    throw new Error(`The next migration is not empty:\n${next}`);
  }

  if (!wrong.includes('DROP TABLE "jobs"')) {
    throw new Error(`Without the config nothing would be lost:\n${wrong}`);
  }

  console.log(
    `The client is the one that Prisma ${version} generates, and its next migration leaves the jobs alone.`,
  );
} finally {
  server.stop();
}
