import { spawn } from "node:child_process";
import {
  chownSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { connect } from "node:net";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { findPort, readId, startPostgres } from "./startPostgres.mjs";

// Runs a command with a new PostgreSQL behind a PgBouncer, which is what DATABASE_URL leads to. After each transaction it gives the connection to somebody else, so whatever a client leaves on it is gone, or belongs to another one.
//
//   node scripts/with-pgbouncer.mjs vitest run packages/postgres

const [file, ...args] = process.argv.slice(2);

if (file === undefined) {
  console.error("with-pgbouncer: which command?");
  process.exit(2);
}

const isRoot = userInfo().uid === 0;

const isOpen = (port) =>
  new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1");

    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
  });

const waitForEnd = (child) =>
  new Promise((resolve) => {
    child.on("error", (error) => {
      console.error(`with-pgbouncer: ${error.message}`);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });

const createSettings = ({ port, behind, users, pid }) => `[databases]
* = host=127.0.0.1 port=${behind}

[pgbouncer]
listen_addr = 127.0.0.1
listen_port = ${port}
unix_socket_dir =
pidfile = ${pid}
auth_type = trust
auth_file = ${users}
pool_mode = transaction
default_pool_size = 20
max_client_conn = 1000
max_prepared_statements = ${process.env.RELAY_BOUNCER_STATEMENTS ?? "100"}
`;

const startBouncer = async (server) => {
  const { port: behind, pathname } = new URL(server);
  const port = await findPort();
  const home = mkdtempSync(path.join(tmpdir(), "relay-pgbouncer-"));
  const settings = path.join(home, "pgbouncer.ini");
  const users = path.join(home, "users.txt");
  const pid = path.join(home, "pid");

  writeFileSync(users, '"relay" ""\n');
  writeFileSync(settings, createSettings({ port, behind, users, pid }));

  // It does not run as root either.
  if (isRoot) {
    for (const mine of [home, settings, users]) {
      chownSync(mine, readId("-u"), readId("-g"));
    }
  }

  const [program, ...options] = isRoot
    ? ["runuser", "-u", "postgres", "--", "pgbouncer", "-q", settings]
    : ["pgbouncer", "-q", settings];

  const child = spawn(program, options, {
    stdio: ["ignore", "ignore", "inherit"],
  });

  const ended = waitForEnd(child);

  const stop = async () => {
    // The child may be `runuser`, which would say something about it.
    process.kill(Number.parseInt(readFileSync(pid, "utf8"), 10), "SIGTERM");
    await ended;
    rmSync(home, { recursive: true, force: true });
  };

  for (let tries = 0; !(await isOpen(port)); tries += 1) {
    if (tries > 100) {
      child.kill();

      throw new Error("PgBouncer does not start.");
    }

    await wait(50);
  }

  return { url: `postgres://relay@127.0.0.1:${port}${pathname}`, stop };
};

const postgres = await startPostgres();

try {
  const { url, stop } = await startBouncer(postgres.url);

  try {
    const child = spawn(file, args, {
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: url },
    });

    // What ends this script ends the command first, so that both servers are still stopped.
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
      process.on(signal, () => child.kill(signal));
    }

    process.exitCode = await waitForEnd(child);
  } finally {
    await stop();
  }
} finally {
  postgres.stop();
}
