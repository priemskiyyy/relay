import path from "node:path";
import { adviseLoading } from "src/utils/internal/adviseLoading";
import { expect, test } from "vitest";

const LOADER =
  'If your app needs more than Node to run, such as tsx, say so: NODE_OPTIONS="--import tsx" pnpm exec relay ...';

/** This package has a `src`. */
const HERE = path.resolve(import.meta.dirname, "../../..");

const createError = (message: string, code: string) =>
  Object.assign(new Error(message), { code });

test("a folder of the app is no package", () => {
  const error = createError(
    "Cannot find package 'src' imported from /shop/relay.config.ts",
    "ERR_MODULE_NOT_FOUND",
  );

  expect(adviseLoading(error, HERE)).toEqual([
    'src is a folder here, and no package. Write "./src/...", or say it in the `paths` of your tsconfig.json',
  ]);

  expect(adviseLoading(error, path.join(HERE, "src"))).toEqual([LOADER]);
});

test("what Node cannot read needs a loader", () => {
  for (const error of [
    new SyntaxError("Unexpected token '<'"),
    new ReferenceError("require is not defined"),
    createError("Unknown file extension", "ERR_UNKNOWN_FILE_EXTENSION"),
    createError("no enums", "ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX"),
  ]) {
    expect(adviseLoading(error, HERE)).toEqual([LOADER]);
  }
});

test("when the app itself says what is wrong, nothing is added to it", () => {
  for (const error of [
    new Error("dock: secret 1 of stripe is missing."),
    createError("Invalid URL", "ERR_INVALID_URL"),
    "a text",
  ]) {
    expect(adviseLoading(error, HERE)).toEqual([]);
  }
});
