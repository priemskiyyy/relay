import { spawn } from "node:child_process";
import { startPostgres } from "./startPostgres.mjs";

// Runs a command with a PostgreSQL in DATABASE_URL: yours, or a new and empty one that is removed at the end. Vitest starts its own, see vitest-postgres.mjs.
//
//   node scripts/with-postgres.mjs bun test
//   RELAY_POSTGRES_BIN=/usr/lib/postgresql/15/bin node scripts/with-postgres.mjs bun test

const [file, ...args] = process.argv.slice(2);

if (file === undefined) {
  console.error("with-postgres: which command?");
  process.exit(2);
}

const run = (env) =>
  new Promise((resolve) => {
    const child = spawn(file, args, {
      stdio: "inherit",
      env: { ...process.env, ...env },
    });

    // What ends this script ends the command first, so that the server is still stopped.
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
      process.on(signal, () => child.kill(signal));
    }

    child.on("error", (error) => {
      console.error(`with-postgres: ${error.message}`);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });

if ((process.env.DATABASE_URL ?? "") === "") {
  const { url, stop } = await startPostgres();

  try {
    process.exitCode = await run({ DATABASE_URL: url });
  } finally {
    stop();
  }
} else {
  process.exitCode = await run({});
}
