import { takeStdout } from "src/utils/internal/takeStdout";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
});

test("only the command writes to stdout, whatever the app has to say", () => {
  const out: unknown[] = [];
  const err: unknown[] = [];
  const before = { ...console };

  vi.spyOn(process.stderr, "write").mockImplementation((text) => {
    err.push(text);

    return true;
  });

  vi.spyOn(process.stdout, "write").mockImplementation((text) => {
    out.push(text);

    return true;
  });

  const say = takeStdout();

  process.stdout.write("[dotenv] injecting env\n");

  // The one of Bun writes past `process.stdout`, whichever of these it is.
  const { log, info, debug, table, dir, group, groupEnd } = console;

  Object.assign(console, before);
  log("log");
  info("info");
  debug("debug");
  table(["table"]);
  dir("dir");
  group("group");
  groupEnd();
  say("{}\n");

  expect(out).toEqual(["{}\n"]);
  expect(err[0]).toBe("[dotenv] injecting env\n");

  for (const word of ["log", "info", "debug", "table", "dir", "group"]) {
    expect(err.join("")).toContain(word);
  }
});
