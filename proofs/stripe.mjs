import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { clearTimeout, setTimeout } from "node:timers";
import { setTimeout as sleep } from "node:timers/promises";
import { dock, follow } from "@priemskiyyy/dock";
import { stripe } from "@priemskiyyy/dock/stripe";
import { Relay } from "@priemskiyyy/relay";
import { postgres } from "@priemskiyyy/relay-postgres";
import connect from "postgres";
import Stripe from "stripe";
import { z } from "zod";
import { startPostgres } from "../scripts/startPostgres.mjs";
import { createTables } from "./webhooks.database.mjs";

// The real Stripe: one webhook that it signs itself, and one that is lost on purpose and found again. It needs a test account and its command, https://docs.stripe.com/stripe-cli. There it makes two customers, and deletes them at the end.
//
//   STRIPE_TEST_KEY=sk_test_... pnpm test:stripe

const { env } = process;
const { STRIPE_TEST_KEY: key = "", STRIPE_API: api } = env;

/** Stripe is quick, and its list a little slower. The test of this script waits for less. */
const PATIENCE = Number.parseInt(env.SECONDS_TO_WAIT ?? "60", 10);

/** So many milliseconds nothing may come after nobody listens any more. */
const SILENCE = PATIENCE * 50;

const TYPE = "customer.created";

/** Dock asks for so many names at once, because the types of Stripe say that it may. */
const TWENTY = [
  "charge.succeeded",
  "charge.updated",
  "coupon.created",
  "coupon.updated",
  "coupon.deleted",
  "customer.created",
  "customer.updated",
  "customer.deleted",
  "invoice.created",
  "invoice.updated",
  "invoice.deleted",
  "plan.created",
  "plan.updated",
  "plan.deleted",
  "price.created",
  "price.updated",
  "price.deleted",
  "product.created",
  "product.updated",
  "product.deleted",
];

const say = (line) => {
  process.stdout.write(`${line}\n`);
};

/** What became of a webhook, in a line. */
const tell = (note) => {
  if (note.answer === "refused") {
    return `refused: ${note.reason}`;
  }

  if (note.answer === "unavailable") {
    return `unavailable: ${note.error.message}`;
  }

  return `${note.answer}: ${note.event.id}`;
};

const createClient = () => {
  if (api === undefined) {
    return new Stripe(key);
  }

  const { protocol, hostname, port } = new URL(api);

  return new Stripe(key, {
    protocol: protocol.replace(":", ""),
    host: hostname,
    port,
    maxNetworkRetries: 0,
  });
};

/** What has to be undone at the end, the newest first. One that fails keeps no other one away. */
const createCleanup = () => {
  const undos = [];
  const state = { isOver: false };

  return {
    state,
    add: (undo) => undos.push(undo),
    run: async () => {
      state.isOver = true;

      const troubles = [];

      while (undos.length > 0) {
        try {
          await undos.pop()();
        } catch (error) {
          troubles.push(error.message);
        }
      }

      return troubles;
    },
  };
};

/** `stripe listen`, as soon as it is ready. It brings what happens there to this machine, signed with a secret of its own. */
const listen = (address, cleanup) =>
  new Promise((resolve, reject) => {
    const words = ["--skip-update", "--color", "off", "--events", TYPE];

    const child = spawn(
      "stripe",
      ["listen", ...words, "--forward-to", address],
      {
        stdio: ["ignore", "pipe", "pipe"],
        // The command takes the key from here, so it stands in no list of processes.
        env: { ...env, STRIPE_API_KEY: key },
        // From npm it is a program that starts another one. In a group of their own both can be ended.
        detached: true,
      },
    );

    let said = "";

    const fail = (what) =>
      reject(
        new Error(`\`stripe listen\` ${what}: ${said.replaceAll(key, "...")}`),
      );

    const tooLate = setTimeout(
      fail,
      PATIENCE * 1_000,
      `was not ready after ${PATIENCE} seconds`,
    );

    const ended = new Promise((done) => {
      child.once("close", done);
    }).then(() => {
      clearTimeout(tooLate);
      fail("ended");
    });

    const stop = async () => {
      try {
        process.kill(-child.pid);
      } catch (error) {
        // Nobody of the group is there any more.
        if (error.code !== "ESRCH") {
          throw error;
        }
      }

      await ended;
    };

    child.once("spawn", () => cleanup.add(stop));
    child.once("error", (error) => {
      clearTimeout(tooLate);

      if (error.code !== "ENOENT") {
        reject(error);

        return;
      }

      reject(
        new Error(
          "There is no command `stripe` here. How to get it: https://docs.stripe.com/stripe-cli",
        ),
      );
    });

    const read = (piece) => {
      said += piece;

      const [secret] = /whsec_\w+/.exec(said) ?? [];

      if (said.includes("Ready!") && secret !== undefined) {
        clearTimeout(tooLate);
        resolve({ secret, stop });
      }
    };

    child.stdout.on("data", read);
    child.stderr.on("data", read);
  });

/** A server that already has its port when `stripe listen` hears of it. Before the app is there, it takes nothing. */
const startServer = async (cleanup) => {
  const door = { take: async () => new Response(null, { status: 503 }) };

  const server = createServer(async (incoming, outgoing) => {
    const { status } = await door.take(
      new Request(`http://localhost${incoming.url}`, {
        method: "POST",
        headers: incoming.headers,
        body: Readable.toWeb(incoming),
        duplex: "half",
      }),
    );

    outgoing.writeHead(status).end();
  });

  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  cleanup.add(() => server.close());

  return { door, address: `http://127.0.0.1:${server.address().port}/stripe` };
};

/** An app that writes down each new customer once, and keeps a copy of each. */
const startApp = ({ client, url, secret }, cleanup) => {
  const sql = connect(url, { max: 5, onnotice: () => {} });

  const write = ({ finish }, text) =>
    finish((tx) => tx`insert into written (text) values (${text})`);

  const relay = new Relay({
    store: postgres({ sql }),
    jobs: {
      webhooks: dock(
        {
          stripe: stripe({
            secrets: [secret],
            envelope: z.object({
              livemode: z.literal(false),
              api_version: z.string().nullable(),
            }),
            events: { [TYPE]: z.object({ id: z.string() }) },
            follow: {
              customer: follow({
                on: [TYPE],
                data: z.object({ id: z.string() }),
                id: ({ id }) => id,
              }),
            },
          }),
        },
        {
          onReceive: (note) => say(`  ${tell(note)}`),
        },
      ),
    },
  });

  const { webhooks } = relay.jobs;

  const worker = relay.worker({
    webhooks: {
      stripe: {
        [TYPE]: ({ id }, tools) =>
          write(tools, `done ${id} ${tools.event.envelope.api_version}`),
        missed: ({ since, types }) =>
          client.events.list({
            created: { gte: Math.floor(since.getTime() / 1_000) },
            types,
            limit: 100,
          }),
        follow: {
          customer: {
            look: async ({ id }, tools) => {
              const { name } = await client.customers.retrieve(id);

              await write(tools, `copy ${id} ${name}`);
            },
            everyone: () => [],
          },
        },
      },
    },
  });

  cleanup.add(async () => {
    await worker.stop();
    await sql.end();
  });
  worker.start();

  return {
    webhooks,
    /** What was written about a customer. */
    read: async (id) => {
      const rows =
        await sql`select text from written where split_part(text, ' ', 2) = ${id} order by text desc`;

      return rows.map(({ text }) => text);
    },
  };
};

/** Done, and looked at. */
const isWhole = (written) =>
  written.some((text) => text.startsWith("done")) &&
  written.some((text) => text.startsWith("copy"));

const play = async (cleanup) => {
  const client = createClient();
  const { url, stop } = await startPostgres();

  cleanup.add(stop);
  await createTables(url);

  const { door, address } = await startServer(cleanup);
  const listening = await listen(address, cleanup);

  const { webhooks, read } = startApp(
    { client, url, secret: listening.secret },
    cleanup,
  );

  door.take = webhooks.stripe;

  const create = async (name) => {
    if (cleanup.state.isOver) {
      throw new Error("Nobody would delete this customer.");
    }

    const creating = client.customers.create({ name });

    // Also one whose answer is still on its way.
    cleanup.add(async () => {
      const [made] = await Promise.allSettled([creating]);

      // Whoever asked for it hears why, and there is nobody to delete.
      if (made.status === "rejected") {
        return;
      }

      const { id } = made.value;

      try {
        await client.customers.del(id);
      } catch (error) {
        throw new Error(
          `${id} is still in your test account: ${error.message}`,
          { cause: error },
        );
      }
    });

    const { id } = await creating;

    return id;
  };

  /** Waits until it is done and copied. Meanwhile somebody may ask for it again and again. */
  const waitFor = async (id, { what, ask = () => {} }) => {
    const end = Date.now() + PATIENCE * 1_000;

    while (!isWhole(await read(id))) {
      if (Date.now() > end) {
        throw new Error(
          `${what} of ${id} was not done after ${PATIENCE} seconds.`,
        );
      }

      await ask();
      await sleep(500);
    }
  };

  // Their clock may be another one than ours.
  const since = new Date(Date.now() - 5 * 60_000);

  say("Stripe tells about a new customer.");

  const first = await create("Relay, a webhook");

  await waitFor(first, { what: "The webhook" });
  await listening.stop();

  say("Nobody listens, and there is another one.");

  const second = await create("Relay, a lost webhook");

  await sleep(SILENCE);

  if ((await read(second)).length > 0) {
    throw new Error("The second one came too, so nothing was lost.");
  }

  say("Dock asks Stripe what never came.");

  await waitFor(second, {
    what: "The lost webhook",
    ask: () => webhooks.again({ since }),
  });

  await client.events.list({ types: TWENTY, limit: 1 });
  say(`  Stripe takes ${TWENTY.length} names at once.`);

  // Whatever would be done twice has a moment for it.
  await sleep(SILENCE);

  const written = [...(await read(first)), ...(await read(second))];

  say(written.map((text) => `  ${text}`).join("\n"));

  // A copy may be made again at any time, because it is always the state of now.
  if (written.filter((text) => text.startsWith("done")).length !== 2) {
    throw new Error("Something was done twice.");
  }

  say(
    "Stripe signed one webhook, and it was done once. The other one never came, and was found and done once too.",
  );
};

/** Whoever has enough of it still gets everything cleaned up, and so does an error that nobody has expected. A second Ctrl-C ends it at once. */
const waitForTrouble = () =>
  new Promise((_, reject) => {
    process.once("uncaughtException", reject);

    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
      process.once(signal, () => reject(new Error("Stopped.")));
    }
  });

const main = async () => {
  if (!/^[rs]k_test_/.test(key)) {
    console.error(
      "Set STRIPE_TEST_KEY to the secret key of a test account. It begins with sk_test_ or rk_test_, and no other one is taken.",
    );

    return 2;
  }

  const cleanup = createCleanup();
  const troubles = [];

  // First of all, because the first steps give nobody else a turn.
  const stopped = waitForTrouble();
  const playing = play(cleanup);

  try {
    await Promise.race([playing, stopped]);
  } catch (error) {
    troubles.push(error.message);
  }

  troubles.push(...(await cleanup.run()));

  // Whoever is stopped in the middle does not know it yet, and may begin something more. It ends at the next thing that is gone.
  await Promise.allSettled([playing]);
  troubles.push(...(await cleanup.run()));

  for (const trouble of troubles) {
    console.error(trouble);
  }

  return Math.min(1, troubles.length);
};

process.exitCode = await main();
