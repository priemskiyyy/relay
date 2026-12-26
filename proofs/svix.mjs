import { execFileSync, spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { findPort, startPostgres } from "../scripts/startPostgres.mjs";
import { createTables, readWritten } from "./webhooks.database.mjs";

// A real sender of Standard Webhooks: the server of Svix, which signs, comes back and changes its secret by itself. Meanwhile the database crashes and the machine is killed. In the end each webhook is written once. It needs Docker.
//
//   node proofs/svix.mjs

const IMAGE = "svix/svix-server:v1.107.1";
const TOTAL = 600;
const CRASHES = 3;
const REPEATED = 50;
const MACHINE = fileURLToPath(new URL("webhooks.machine.mjs", import.meta.url));

const docker = (...words) =>
  execFileSync("docker", words, { encoding: "utf8" });

/** The server of Svix with a database of its own, and a function that asks its API. */
const startSvix = async () => {
  const server = await startPostgres();
  const port = await findPort();
  const name = `relay-svix-${process.pid}`;

  const settings = {
    SVIX_DB_DSN: server.url,
    SVIX_LISTEN_ADDRESS: `127.0.0.1:${port}`,
    SVIX_JWT_SECRET: "a-secret-of-this-test",
    SVIX_QUEUE_TYPE: "memory",
    SVIX_CACHE_TYPE: "memory",
    // It sends to no address of its own network, unless somebody says so.
    SVIX_WHITELIST_SUBNETS: '["127.0.0.0/8"]',
    // Real ones wait for minutes and hours.
    SVIX_RETRY_SCHEDULE: `[${Array.from({ length: 40 }, () => 1).join()}]`,
  };

  const words = Object.entries(settings).flatMap(([key, value]) => [
    "-e",
    `${key}=${value}`,
  ]);

  const stop = () => {
    docker("rm", "-f", name);
    server.stop();
  };

  docker("run", "-d", "--network", "host", "--name", name, ...words, IMAGE);

  const ask = async (method, path, body) => {
    const response = await fetch(`http://127.0.0.1:${port}/api/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${ask.token}`,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const text = await response.text();

    if (!response.ok) {
      throw new Error(`Svix says ${response.status} to ${path}: ${text}`);
    }

    return text === "" ? null : JSON.parse(text);
  };

  try {
    const said = docker("exec", name, "svix-server", "jwt", "generate");

    ask.token = said.trim().split(/\s/).at(-1);

    for (let tries = 0; tries < 100; tries += 1) {
      const isReady = await ask("GET", "/app").then(
        () => true,
        () => false,
      );

      if (isReady) {
        return { ask, stop };
      }

      await sleep(200);
    }

    throw new Error(`Svix does not start.\n${docker("logs", name)}`);
  } catch (error) {
    stop();

    throw error;
  }
};

const play = async (svix, server) => {
  const port = await findPort();
  const state = { machine: null, secrets: [], kills: 0 };

  const startMachine = () => {
    state.machine = spawn(process.execPath, [MACHINE], {
      stdio: ["ignore", "ignore", "inherit"],
      env: {
        ...process.env,
        DATABASE_URL: server.url,
        PORT: `${port}`,
        CARELESS: "no",
        SECRETS: JSON.stringify({
          stripeSecrets: ["whsec_nobody"],
          mailSecrets: state.secrets,
        }),
      },
    });
  };

  const { id: app } = await svix.ask("POST", "/app", { name: "shop" });

  const { id } = await svix.ask("POST", `/app/${app}/endpoint`, {
    url: `http://127.0.0.1:${port}/mails`,
  });

  const secret = `/app/${app}/endpoint/${id}/secret`;

  const readSecret = async () => {
    const { key } = await svix.ask("GET", secret);

    return key;
  };

  const numbers = Array.from({ length: TOTAL }, (_, number) => number);
  const messages = [];

  const send = async () => {
    for (
      let number = numbers.shift();
      number !== undefined;
      number = numbers.shift()
    ) {
      const { id: message } = await svix.ask("POST", `/app/${app}/msg`, {
        eventType: "email.bounced",
        payload: {
          type: "email.bounced",
          timestamp: new Date(),
          data: { number },
        },
      });

      messages.push(message);
      await sleep(Math.random() * 100);
    }
  };

  /** Kills the machine, so what it was doing is done by the next one, which may know other secrets. */
  const deploy = () => {
    state.machine.kill("SIGKILL");
    state.kills += 1;
    startMachine();
  };

  const makeTrouble = async () => {
    for (let crashes = 0; crashes < CRASHES; crashes += 1) {
      await sleep(800);
      server.crash();
      await sleep(600);
      server.start();
      await sleep(500);

      // Svix signs with both for a day. So the machine may learn the new one later, and forget the old one at once.
      if (crashes === 1) {
        await svix.ask("POST", `${secret}/rotate`, {});
        await sleep(500);
        state.secrets = [await readSecret()];
      }

      deploy();
    }
  };

  const readTries = async () => {
    const answers = await svix.ask(
      "GET",
      `/app/${app}/attempt/endpoint/${id}?limit=250&status=2`,
    );

    return answers.data.length;
  };

  const isTakenTwice = async (message) => {
    const { data } = await svix.ask(
      "GET",
      `/app/${app}/attempt/msg/${message}?limit=50&status=0`,
    );

    return data.length > 1;
  };

  /** Lets Svix send some again that are written already, and waits until each was accepted a second time. */
  const repeat = async () => {
    const chosen = messages.slice(0, REPEATED);

    for (const message of chosen) {
      await svix.ask(
        "POST",
        `/app/${app}/msg/${message}/endpoint/${id}/resend`,
        {},
      );
    }

    const end = Date.now() + 20_000;

    for (;;) {
      const answers = await Promise.all(chosen.map(isTakenTwice));
      const count = answers.filter(Boolean).length;

      if (count === REPEATED || Date.now() > end) {
        return count;
      }

      await sleep(200);
    }
  };

  try {
    await createTables(server.url);
    state.secrets = [await readSecret()];

    const [first] = state.secrets;

    startMachine();
    await Promise.all([makeTrouble(), send(), send(), send(), send()]);

    // Svix comes back after each no.
    const end = Date.now() + 40_000;
    let seen = await readWritten(server.url);

    while (seen.different < TOTAL && Date.now() < end) {
      await sleep(500);
      seen = await readWritten(server.url);
    }

    const repeated = await repeat();

    return {
      ...(await readWritten(server.url)),
      repeated,
      kills: state.kills,
      refused: await readTries(),
      isRotated: state.secrets[0] !== first,
    };
  } finally {
    state.machine?.kill("SIGKILL");
  }
};

const assert = (isTrue, message) => {
  if (!isTrue) {
    console.error(message);
    process.exitCode = 1;
  }
};

const svix = await startSvix();
const server = await startPostgres();

try {
  const result = await play(svix, server);

  console.log(`${IMAGE}: ${JSON.stringify(result)}`);

  assert(
    result.written === TOTAL && result.different === TOTAL,
    "A webhook of Svix was lost, or done twice.",
  );
  assert(
    result.repeated === REPEATED,
    "Not all of those that Svix sent again were accepted, so nobody knows whether they would be done twice.",
  );
  assert(result.refused > 0, "Svix heard no no, so this says nothing.");
  assert(result.isRotated, "The secret is still the first one.");
} finally {
  server.stop();
  svix.stop();
}

if (process.exitCode !== 1) {
  console.log(
    `${TOTAL} webhooks of a real sender are written once each, also the ${REPEATED} that it sent again, over ${CRASHES} crashes of the database, killed machines and a change of the secret.`,
  );
}
