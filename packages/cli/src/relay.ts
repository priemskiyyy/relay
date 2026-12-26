#!/usr/bin/env node
import { createTerminal } from "src/utils/internal/createTerminal";
import { takeStdout } from "src/utils/internal/takeStdout";
import { runCli } from "src/utils/runCli";

const write = takeStdout();

const code = await runCli(
  process.argv.slice(2),
  createTerminal(process.cwd(), write),
);

// The client of the app keeps its connections open, and they would keep the process.
write("", () => {
  process.exit(code);
});
