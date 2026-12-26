import type { App } from "src/types/internal/App";
import { CommandError } from "src/utils/internal/CommandError";
import { readRelay } from "src/utils/internal/readRelay";

/** The jobs of the app, and its PostgreSQL. */
export const readApp = (config: unknown): App => {
  const { store, jobs } = readRelay(config)["~relay"];
  const { "~ask": ask } = store;

  if (ask === undefined) {
    throw new CommandError(
      "the commands ask PostgreSQL, and this relay has another store.",
    );
  }

  return { jobs, ask, store };
};
