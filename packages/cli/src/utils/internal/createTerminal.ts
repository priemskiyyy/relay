import { existsSync } from "node:fs";
import nodeModule from "node:module";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import type { Terminal } from "src/types/internal/Terminal";
import { adviseLoading } from "src/utils/internal/adviseLoading";
import { CommandError } from "src/utils/internal/CommandError";
import { createResolve } from "src/utils/internal/createResolve";
import { readAliases } from "src/utils/internal/readAliases";
import { toMessage } from "src/utils/internal/toMessage";

const NAMES = ["ts", "mts", "js", "mjs"].map((end) => `relay.config.${end}`);

const load = async (folder: string) => {
  const file = NAMES.map((name) => path.join(folder, name)).find(existsSync);

  if (file === undefined) {
    throw new CommandError(
      'there is no relay.config.ts in this folder. Write one: export { relay } from "./src/relay";',
    );
  }

  // Bun reads the tsconfig itself. It has no such hooks, and would not even import their name.
  if (process.versions.bun === undefined) {
    nodeModule.registerHooks({ resolve: createResolve(readAliases(folder)) });
  }

  try {
    const config: unknown = await import(pathToFileURL(file).href);

    return config;
  } catch (error) {
    throw new CommandError(
      `${path.basename(file)} cannot be loaded: ${toMessage(error)}`,
      { next: adviseLoading(error, folder), cause: error },
    );
  }
};

const ask = async (question: string) => {
  const lines = createInterface({
    input: process.stdin,
    // What is asked is no part of the answer.
    output: process.stderr,
  });

  try {
    return await lines.question(question);
  } finally {
    lines.close();
  }
};

/** The real terminal, and the app in this folder. */
export const createTerminal = (
  folder: string,
  write: (text: string) => unknown,
): Terminal => ({
  say: (line) => {
    write(`${line}\n`);
  },
  complain: (line) => {
    process.stderr.write(`${line}\n`);
  },
  question: process.stdin.isTTY ? ask : null,
  load: () => load(folder),
});
