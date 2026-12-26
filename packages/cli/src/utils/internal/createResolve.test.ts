import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createResolve } from "src/utils/internal/createResolve";
import { readAliases } from "src/utils/internal/readAliases";
import { afterEach, beforeEach, expect, test } from "vitest";

let home = "";

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "relay-cli-"));
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

const write = (files: { [name: string]: string }) => {
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(home, name);

    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
};

/** Where Node looks for it in the end, seen from this folder. */
const resolve = (specifier: string, from = "src/app.ts") => {
  const parentURL = pathToFileURL(path.join(home, from)).href;

  const { url } = createResolve(readAliases(home))(
    specifier,
    { parentURL, conditions: [], importAttributes: {} },
    (found) => ({ url: found }),
  );

  return url.replace(`${pathToFileURL(home).href}/`, "");
};

test("files without their ending, folders, and .js for .ts", () => {
  write({
    "src/relay.ts": "",
    "src/jobs/index.ts": "",
    "src/old.js": "",
    "src/both.js": "",
    "src/both.ts": "",
    "src/index.ts": "",
    "src/plain.js": "",
    "src/folder/index.js": "",
  });

  expect(resolve("./plain")).toBe("src/plain.js");
  expect(resolve("./folder")).toBe("src/folder/index.js");
  expect(resolve("..", "src/jobs/index.ts")).toBe("src/index.ts");
  expect(resolve(".")).toBe("src/index.ts");

  expect(resolve("./relay")).toBe("src/relay.ts");
  expect(resolve("./relay.ts")).toBe("src/relay.ts");
  expect(resolve("./relay.js")).toBe("src/relay.ts");
  expect(resolve("./jobs")).toBe("src/jobs/index.ts");
  expect(resolve("../src/old.js")).toBe("src/old.js");
  expect(resolve("./both.js")).toBe("src/both.js");

  // Node says itself that it is not there, and that it knows the others.
  expect(resolve("./nothing")).toBe("./nothing");
  expect(resolve("postgres")).toBe("postgres");
  expect(resolve("node:fs")).toBe("node:fs");
});

test("a package is left alone", () => {
  write({ "node_modules/a/relay.ts": "" });

  expect(resolve("./relay", "node_modules/a/index.js")).toBe("./relay");
});

test("the paths of a tsconfig, with its comments and commas", () => {
  write({
    "tsconfig.json": `\uFEFF{
      // "paths": {} is not meant here
      "compilerOptions": {
        /* neither
           here */
        "paths": {
          "src/*": ["./src/*"], // a comment after a comma
          "@/*": ["./src/*", "./lib/*"],
          "@/deep/*": ["./deep/*"],
          "#env": ["./src/env.ts"],
          "*.job": ["./jobs/*.ts",],
        },
      },
    }`,
    "src/relay.ts": "",
    "src/env.ts": "",
    "src/deep/one.ts": "",
    "lib/mail/index.ts": "",
    "deep/one.ts": "",
    "jobs/a.ts": "",
  });

  expect(resolve("src/relay")).toBe("src/relay.ts");
  expect(resolve("@/relay.js")).toBe("src/relay.ts");
  expect(resolve("@/mail")).toBe("lib/mail/index.ts");
  expect(resolve("@/deep/one")).toBe("deep/one.ts");
  expect(resolve("#env")).toBe("src/env.ts");
  expect(resolve("#env/more")).toBe("#env/more");
  expect(resolve("a.job")).toBe("jobs/a.ts");
  expect(resolve("src/nothing")).toBe("src/nothing");
  expect(resolve("@priemskiyyy/relay")).toBe("@priemskiyyy/relay");
});

test("a tsconfig that extends others", () => {
  write({
    "tsconfig.json":
      '{ "extends": ["./config/first.json", "./config/last.json", "@shop/tsconfig", "./none.json"] }',
    "config/first.json":
      '{ "compilerOptions": { "paths": { "~/*": ["./wrong/*"] } } }',
    "config/last.json":
      '{ "compilerOptions": { "baseUrl": "../src", "paths": { "~/*": ["./*"] } } }',
    "src/relay.ts": "",
  });

  expect(resolve("~/relay")).toBe("src/relay.ts");
});

test("without an ending, and from the folder of the app", () => {
  write({
    "tsconfig.json": '{ "extends": "./config/base" }',
    "config/base.json":
      '{ "compilerOptions": { "paths": { "~/*": ["${configDir}/src/*"] } } }',
    "src/relay.ts": "",
  });

  expect(resolve("~/relay")).toBe("src/relay.ts");
});

test("a tsconfig that nobody can read is named", () => {
  write({ "tsconfig.json": "{ paths: 1 }" });

  expect(() => readAliases(home)).toThrow(
    `${path.join(home, "tsconfig.json")} cannot be read: `,
  );
});

test("no tsconfig, or one that says nothing", () => {
  expect(readAliases(home)).toEqual([]);

  for (const text of [
    "",
    " // nothing",
    "{}",
    "[]",
    "1",
    '{ "compilerOptions": { "paths": 1 } }',
  ]) {
    write({ "tsconfig.json": text });

    expect(readAliases(home)).toEqual([]);
  }
});
