import { execFile, execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { workspace } from "../scripts/packages.mjs";

// The packages take clients that are older than those in the lockfile. This installs the oldest of each into a copy of the workspace, and runs the types, all laws and the examples there.
//
//   node proofs/oldest.mjs
//   node proofs/oldest.mjs kysely=0.28.10    another version than the oldest

const copy = path.join(workspace, ".artifacts", "oldest");
const run = promisify(execFile);

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

const readPeers = (name) =>
  readJson(path.join(workspace, "packages", name, "package.json"))
    .peerDependencies;

const toOldest = (range) => /^>=(\S+)/.exec(range)?.[1];

const promised = Object.entries({
  ...readPeers("postgres"),
  ...readPeers("effect"),
}).flatMap(([name, range]) => {
  const version = toOldest(range);

  return version === undefined ? [] : [[name, version]];
});

const versions = {
  // The store imports none of these, so no `peerDependencies` name them. The docs do.
  // Until 3.4.1, postgres.js goes on with a transaction on another connection when its own breaks, and saves the second half alone.
  postgres: "3.4.2",
  pg: "8.11.0",
  "@electric-sql/pglite": "0.3.0",
  ...Object.fromEntries(promised),
};

for (const word of process.argv.slice(2)) {
  const [name, version] = word.split("=");

  if (versions[name] === undefined || version === undefined) {
    console.error(`"${word}" is none of ${Object.keys(versions).join(", ")}`);
    process.exit(2);
  }

  versions[name] = version;
}

const { "@prisma/client": prisma } = versions;

Object.assign(versions, { "@prisma/adapter-pg": prisma, prisma });

const ask = async (command, words, folder = ".") => {
  try {
    const { stdout } = await run(command, words, {
      cwd: path.join(copy, folder),
      maxBuffer: 64 * 1024 * 1024,
    });

    return stdout;
  } catch (error) {
    throw new Error(
      `${command} ${words.join(" ")} fails in ${folder}:\n${error.stdout}\n${error.stderr}`,
      { cause: error },
    );
  }
};

const changeFile = (file, change) => {
  const target = path.join(copy, file);
  const text = readFileSync(target, "utf8");
  const changed = change(text);

  if (changed === text) {
    throw new Error(`${file} has nothing to change any more`);
  }

  writeFileSync(target, changed);
};

const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard"],
  { cwd: workspace, encoding: "utf8" },
)
  .split("\n")
  .filter((file) => file !== "");

rmSync(copy, { recursive: true, force: true });
mkdirSync(copy, { recursive: true });

for (const file of files) {
  cpSync(path.join(workspace, file), path.join(copy, file));
}

/** The same packages, with the oldest version of each that has one. */
const replaceVersions = (dependencies = {}) =>
  Object.fromEntries(
    Object.entries(dependencies).map(([name, version]) => [
      name,
      versions[name] ?? version,
    ]),
  );

const manifests = files.filter((file) =>
  /^(?:packages|examples|proofs)\/(?:.+\/)?package\.json$/.test(file),
);

for (const file of manifests) {
  changeFile(file, (text) => {
    const manifest = JSON.parse(text);

    const dependencies = replaceVersions(manifest.dependencies);
    const devDependencies = replaceVersions(manifest.devDependencies);

    if (dependencies["@prisma/client"] !== undefined) {
      devDependencies.prisma = prisma;
    }

    return JSON.stringify(
      { ...manifest, dependencies, devDependencies },
      null,
      2,
    );
  });
}

// Prisma 6 reads no config of 7. It has the address in its schema, and an engine of its own unless somebody says no.
rmSync(path.join(copy, "examples/prisma/prisma.config.ts"));
changeFile("examples/prisma/prisma/schema.prisma", (text) =>
  text
    .replace(/(provider\s+= "prisma-client"\n)/, '$1  engineType = "client"\n')
    .replace(
      /(provider\s*= "postgresql"\n)/,
      '$1  url = env("DATABASE_URL")\n',
    ),
);

// A transaction in a transaction is new in Prisma 7.
changeFile("examples/prisma/src/shop.test.ts", (text) =>
  text.replace(/test\("a transaction in a transaction[\s\S]*?\n\}\);\n/, ""),
);

// Prisma 6 never gives a connection back that broke in a transaction, so its end waits for ever.
changeFile("examples/prisma/src/store.test.ts", (text) =>
  text.replace("afterAll(() => db.$disconnect());\n", ""),
);

// This Kysely has no dialect for PGlite yet.
changeFile("packages/postgres/src/utils/kysely.test.ts", (text) =>
  text
    .replace("  PGliteDialect,\n", "")
    .replace(/describe\("over PGlite"[\s\S]*?\n\}\);\n/, ""),
);

// `rollback` is new in postgres.js 4.
changeFile("packages/postgres/src/utils/postgres.test.ts", (text) =>
  text.replace(/test\("[^"]*rolled back by hand[\s\S]*?\n\}\);\n/g, ""),
);

// Its program would be downloaded, and nobody asks it here.
changeFile("pnpm-workspace.yaml", (text) =>
  text.replace(
    "allowBuilds:\n",
    'allowBuilds:\n  prisma: false\n  "@prisma/engines": false\n  "@prisma/client": false\n',
  ),
);

await ask("pnpm", ["install", "--no-frozen-lockfile"]);
await ask("pnpm", ["exec", "prisma", "generate"], "examples/prisma");
await ask("pnpm", ["--silent", "build"]);

const readInstalled = ([folder, name]) => {
  const { version } = readJson(
    path.join(copy, folder, "node_modules", name, "package.json"),
  );

  if (version !== versions[name]) {
    throw new Error(`${name} is ${version}, and not ${versions[name]}`);
  }

  return `${name} ${version}`;
};

const installed = [
  ["packages/postgres", "postgres"],
  ["packages/postgres", "pg"],
  ["packages/postgres", "@electric-sql/pglite"],
  ["packages/postgres", "kysely"],
  ["packages/postgres", "drizzle-orm"],
  ["packages/effect", "effect"],
  ["examples/prisma", "@prisma/client"],
].map(readInstalled);

await Promise.all(
  [
    "packages/postgres",
    "packages/effect",
    "examples/guide",
    "examples/prisma",
  ].map((folder) =>
    // What a test imports is not used any more when the test is gone.
    ask(
      "pnpm",
      ["exec", "tsc", "--noEmit", "--noUnusedLocals", "false"],
      folder,
    ),
  ),
);

const said = await ask("pnpm", [
  ...["exec", "vitest", "run", "--no-color"],
  ...["packages/postgres", "packages/effect", "examples"],
]);

const count = /Tests\s+(\d+) passed/.exec(said)?.[1];

if (count === undefined) {
  throw new Error(`Nobody knows how many tests ran:\n${said}`);
}

process.stdout.write(`${count} tests pass with ${installed.join(", ")}.\n`);
