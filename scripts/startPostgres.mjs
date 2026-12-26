import { spawnSync } from "node:child_process";
import {
  chownSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";

const findPrograms = () => {
  const { RELAY_POSTGRES_BIN: given } = process.env;
  const debian = "/usr/lib/postgresql";

  if (given !== undefined) {
    return given;
  }

  if (!existsSync(debian)) {
    return "";
  }

  const [newest] = readdirSync(debian)
    .filter((name) => /^\d+$/.test(name))
    .toSorted((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10));

  if (newest === undefined) {
    return "";
  }

  return path.join(debian, newest, "bin");
};

const isRoot = userInfo().uid === 0;

/** The id of the user or the group `postgres`. */
export const readId = (flag) => {
  const { status, stdout } = spawnSync("id", [flag, "postgres"], {
    encoding: "utf8",
  });

  if (status !== 0) {
    throw new Error(
      "PostgreSQL does not run as root, and there is no user `postgres`. Set DATABASE_URL instead.",
    );
  }

  return Number.parseInt(stdout, 10);
};

const call = (name, options) => {
  const program = path.join(findPrograms(), name);

  const [first, ...rest] = isRoot
    ? ["runuser", "-u", "postgres", "--", program, ...options]
    : [program, ...options];

  const { status, stdout, stderr, error } = spawnSync(first, rest, {
    encoding: "utf8",
    cwd: "/",
  });

  if (status !== 0) {
    throw new Error(
      `${name} failed. ${error?.message ?? ""}\n${stdout ?? ""}${stderr ?? ""}`,
    );
  }
};

/** A port that nobody uses. */
export const findPort = () =>
  new Promise((resolve) => {
    const server = createServer();

    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();

      server.close(() => resolve(port));
    });
  });

/** Starts a new and empty server, whose data is thrown away by `stop`. After a `crash` it can `start` again. RELAY_POSTGRES_BIN says which PostgreSQL, and otherwise it is the newest of this machine. */
export const startPostgres = async () => {
  // Not in the checkout: it may be in a folder that the user `postgres` cannot enter.
  const home = mkdtempSync(path.join(tmpdir(), "relay-postgres-"));
  const data = path.join(home, "data");

  const remove = () => rmSync(home, { recursive: true, force: true });

  if (isRoot) {
    chownSync(home, readId("-u"), readId("-g"));
  }

  try {
    // Many servers sort by the rules of a language, where `a` comes before `B`. Relay must not count on code points.
    call("initdb", [
      ...["-D", data, "-A", "trust", "-U", "relay", "-E", "UTF8"],
      ...["--locale=C.UTF-8", "--locale-provider=icu", "--icu-locale=en-US"],
    ]);
  } catch (error) {
    remove();

    throw error;
  }

  // As late as possible, because anybody may take it until the server has it.
  const port = await findPort();

  // Nobody waits for the disk, because nobody needs the data.
  const settings = [
    `-p ${port}`,
    `-k ${home}`,
    "-c listen_addresses=127.0.0.1",
    "-c max_connections=300",
    "-c fsync=off",
    "-c synchronous_commit=off",
    "-c full_page_writes=off",
  ].join(" ");

  const start = () =>
    call("pg_ctl", [
      ...["-D", data, "-o", settings, "-l", path.join(home, "log")],
      ...["-w", "start"],
    ]);

  // Without a goodbye, as when its machine has a bad day.
  const crash = () =>
    call("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"]);

  try {
    start();
  } catch (error) {
    remove();

    throw error;
  }

  return {
    url: `postgres://relay@127.0.0.1:${port}/postgres`,
    crash,
    start,
    stop: () => {
      crash();
      remove();
    },
  };
};
