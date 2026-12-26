import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Webhook } from "standardwebhooks";
import Stripe from "stripe";
import { findPort, startPostgres } from "../scripts/startPostgres.mjs";
import { createTables, readWritten } from "./webhooks.database.mjs";

// Two senders send webhooks to a machine, as Stripe and a mail service would, and come back until they hear yes. Meanwhile the database crashes, the machine is killed, and both secrets are changed for others. In the end each webhook is written once.
//
//   node proofs/webhooks.mjs

const EACH = 1_500;
const CRASHES = 4;
const MACHINE = fileURLToPath(new URL("webhooks.machine.mjs", import.meta.url));

const old = { stripe: "whsec_the-old-one", mails: `whsec_${btoa("old one!")}` };

const next = {
  stripe: "whsec_the-new-one",
  mails: `whsec_${btoa("new one!")}`,
};

const secrets = {
  stripeSecrets: [next.stripe, old.stripe],
  mailSecrets: [next.mails, old.mails],
};

const { webhooks: library } = new Stripe("sk_test_nothing");

/** Signed by the libraries of the senders, and not by Dock. */
const sign = (sender, number, secret) => {
  const now = new Date();
  const data = { number };

  if (sender === "stripe") {
    const body = JSON.stringify({
      id: `evt_${number}`,
      object: "event",
      type: "invoice.paid",
      created: Math.floor(now.getTime() / 1000),
      data: { object: data },
    });

    return {
      body,
      headers: {
        "stripe-signature": library.generateTestHeaderString({
          payload: body,
          secret,
        }),
      },
    };
  }

  const id = `msg_${number}`;
  const body = JSON.stringify({ type: "email.bounced", timestamp: now, data });

  return {
    body,
    headers: {
      "webhook-id": id,
      "webhook-timestamp": `${Math.floor(now.getTime() / 1000)}`,
      "webhook-signature": new Webhook(secret).sign(id, now, body),
    },
  };
};

const play = async ({ isCareless }) => {
  const server = await startPostgres();
  const port = await findPort();
  const count = { sent: 0, refused: 0, again: 0, crashes: 0, kills: 0 };
  const state = { machine: null, secret: old };

  const startMachine = () => {
    state.machine = spawn(process.execPath, [MACHINE], {
      stdio: ["ignore", "ignore", "inherit"],
      env: {
        ...process.env,
        DATABASE_URL: server.url,
        PORT: `${port}`,
        CARELESS: isCareless ? "yes" : "no",
        SECRETS: JSON.stringify(secrets),
      },
    });
  };

  const post = async (sender, number) => {
    count.sent += 1;

    try {
      const { ok } = await fetch(`http://127.0.0.1:${port}/${sender}`, {
        method: "POST",
        ...sign(sender, number, state.secret[sender]),
        signal: AbortSignal.timeout(5_000),
      });

      return ok;
    } catch {
      return false;
    }
  };

  /** Comes back until it hears yes, and now and then once more, as senders do. */
  const deliver = async (sender, number) => {
    while (!(await post(sender, number))) {
      count.refused += 1;
      await sleep(100 + Math.random() * 200);
    }

    if (Math.random() < 0.1) {
      count.again += 1;
      await post(sender, number);
    }
  };

  const queue = Array.from({ length: EACH }, (_, number) => [
    ["stripe", number],
    ["mails", number],
  ]).flat();

  const total = queue.length;

  const send = async () => {
    for (let one = queue.shift(); one !== undefined; one = queue.shift()) {
      await deliver(...one);
      await sleep(Math.random() * 20);
    }
  };

  const makeTrouble = async () => {
    while (count.crashes < CRASHES && queue.length > 0) {
      await sleep(700);
      server.crash();
      count.crashes += 1;
      await sleep(400);
      server.start();
      await sleep(500);
      state.machine.kill("SIGKILL");
      count.kills += 1;
      startMachine();

      if (count.crashes === CRASHES / 2) {
        state.secret = next;
      }
    }
  };

  try {
    await createTables(server.url);
    startMachine();
    await Promise.all([makeTrouble(), ...Array.from({ length: 12 }, send)]);

    return { ...count, total, ...(await readWritten(server.url)) };
  } finally {
    state.machine?.kill("SIGKILL");
    server.stop();
  }
};

const assert = (isTrue, message) => {
  if (!isTrue) {
    console.error(message);
    process.exitCode = 1;
  }
};

const plays = [play({ isCareless: false }), play({ isCareless: true })];

// When one of them fails, the other one still stops its database.
await Promise.allSettled(plays);

const [careful, careless] = await Promise.all(plays);

console.log(`Dock:              ${JSON.stringify(careful)}`);
console.log(`yes before stored: ${JSON.stringify(careless)}`);

assert(
  careful.written === careful.total && careful.different === careful.total,
  "Dock lost a webhook, or did one twice.",
);
assert(careful.crashes === CRASHES, "The database did not crash often enough.");
assert(careful.refused > 0, "Nobody heard no, so this says nothing.");
assert(
  careless.different < careless.total,
  "The careless one lost nothing, so this proof would not see a mistake.",
);

if (process.exitCode !== 1) {
  console.log(
    `${careful.total} webhooks are written once each, over ${careful.crashes} crashes of the database, ${careful.kills} killed machines and a change of the secrets.`,
  );
}
