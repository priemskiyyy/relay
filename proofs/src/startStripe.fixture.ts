import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { text } from "node:stream/consumers";
import Stripe from "stripe";
import { z } from "zod";

const SECRET = "whsec_of_this_test";

/** `stripe listen`: it asks for what happens, for as long as it runs, and says when it is ready. */
const LISTEN = `
const { argv, env, stderr } = process;
const read = (name) => encodeURIComponent(argv[argv.indexOf(name) + 1]);

const answer = await fetch(
  \`\${env.STRIPE_API}/listen?to=\${read("--forward-to")}&events=\${read("--events")}\`,
  { headers: { authorization: \`Bearer \${env.STRIPE_API_KEY}\` } },
);

for await (const piece of answer.body) {
  stderr.write(piece);
}
`;

/** From npm it is a small program that starts the real one and waits for it. Whoever ends only the first leaves the second behind. */
const COMMAND = `#!/usr/bin/env node
const { spawnSync } = require("node:child_process");
const { argv, execPath } = process;
const [, , ...words] = argv;

spawnSync(execPath, [\`\${__dirname}/listen.mjs\`, ...words], { stdio: "inherit" });
`;

type Customer = { id: string; object: "customer"; name: string };

type Happened = {
  id: string;
  type: string;
  created: number;
  api_version: string;
  livemode: boolean;
  data: { object: Customer };
};

const port = z.object({ port: z.number() });
const { webhooks } = new Stripe("sk_test_nothing");

type Trouble =
  | "none"
  | "signs with another secret"
  | "lists nothing"
  | "is never ready"
  | "keeps the second customer";

/** A Stripe that knows customers, tells about them, and lists what it told. */
export const startStripe = async (trouble: Trouble = "none") => {
  const customers = new Map<string, Customer>();
  const events: Happened[] = [];
  const listeners = new Set<string>();
  const troubles: unknown[] = [];
  const seen = { keys: new Set<string>(), sent: 0, made: 0, troubles };

  const tell = async (event: Happened) => {
    const payload = JSON.stringify(event);

    const signature = webhooks.generateTestHeaderString({
      payload,
      secret: trouble === "signs with another secret" ? "whsec_other" : SECRET,
    });

    for (const to of listeners) {
      seen.sent += 1;
      await fetch(to, {
        method: "POST",
        body: payload,
        headers: { "stripe-signature": signature },
      });
    }
  };

  const create = (name: string) => {
    seen.made += 1;

    const customer: Customer = {
      id: `cus_${seen.made}`,
      object: "customer",
      name,
    };

    const event = {
      id: `evt_${seen.made}`,
      type: "customer.created",
      created: Math.floor(Date.now() / 1_000),
      api_version: "2026-01-01.test",
      livemode: false,
      data: { object: customer },
    };

    customers.set(customer.id, customer);
    events.push(event);
    setTimeout(() => {
      tell(event).catch((error: unknown) => seen.troubles.push(error));
    }, 20);

    return customer;
  };

  const listen = (address: URL, answer: ServerResponse) => {
    const to = address.searchParams.get("to") ?? "";

    listeners.add(to);
    answer.once("close", () => listeners.delete(to));
    answer.write("Getting ready...\n");

    if (trouble !== "is never ready") {
      answer.write(
        `> Ready! Your webhook signing secret is ${SECRET} (^C to quit)\n`,
      );
    }
  };

  const answerJson = async (asked: IncomingMessage, address: URL) => {
    const body = new URLSearchParams(await text(asked));
    const id = address.pathname.split("/").at(-1) ?? "";

    if (address.pathname === "/v1/events") {
      return {
        object: "list",
        url: "/v1/events",
        has_more: false,
        data: trouble === "lists nothing" ? [] : events.toReversed(),
      };
    }

    if (asked.method === "POST") {
      return create(body.get("name") ?? "");
    }

    if (asked.method === "DELETE") {
      if (trouble === "keeps the second customer" && id === "cus_2") {
        return { error: { type: "api_error", message: "Not now." } };
      }

      customers.delete(id);

      return { id, object: "customer", deleted: true };
    }

    return customers.get(id) ?? null;
  };

  const server = createServer((asked, answer) => {
    const address = new URL(asked.url ?? "", "http://localhost");

    seen.keys.add(asked.headers.authorization ?? "");

    if (address.pathname === "/listen") {
      listen(address, answer);

      return;
    }

    answerJson(asked, address).then(
      (json) => {
        answer.statusCode = json !== null && "error" in json ? 400 : 200;
        answer.setHeader("content-type", "application/json");
        answer.end(JSON.stringify(json));
      },
      (error: unknown) => answer.destroy(new Error("broken", { cause: error })),
    );
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const home = mkdtempSync(path.join(tmpdir(), "relay-stripe-"));
  const command = path.join(home, "stripe");

  writeFileSync(path.join(home, "listen.mjs"), LISTEN);
  writeFileSync(command, COMMAND);
  chmodSync(command, 0o755);

  return {
    /** Where its API is, and where its command. */
    address: `http://127.0.0.1:${port.parse(server.address()).port}`,
    home,
    customers,
    /** Who listens right now. */
    listeners,
    seen,
    stop: () => {
      server.closeAllConnections();
      server.close();
      rmSync(home, { recursive: true, force: true });
    },
  };
};
