import { createServer } from "node:http";
import { Readable } from "node:stream";
import { dock } from "@priemskiyyy/dock";
import { standard } from "@priemskiyyy/dock/standard";
import { stripe } from "@priemskiyyy/dock/stripe";
import { Relay } from "@priemskiyyy/relay";
import { postgres } from "@priemskiyyy/relay-postgres";
import connect from "postgres";
import { z } from "zod";

// One machine of proofs/webhooks.mjs, a process of its own. It receives webhooks and works on them.

const {
  DATABASE_URL: url,
  PORT: port,
  CARELESS: careless,
  SECRETS,
} = process.env;

const { stripeSecrets, mailSecrets } = JSON.parse(SECRETS);

const sql = connect(url, { max: 10, connect_timeout: 2, onnotice: () => {} });
const data = z.object({ number: z.number() });

const relay = new Relay({
  store: postgres({ sql }),
  jobs: {
    webhooks: dock(
      {
        stripe: stripe({
          secrets: stripeSecrets,
          events: { "invoice.paid": data },
        }),
        mails: standard({
          secrets: mailSecrets,
          events: { "email.bounced": data },
        }),
      },
      {
        timeout: "1s",
        retry: { times: 50, longest: "1s" },
        onReceive: () => {},
      },
    ),
  },
});

const write =
  (sender) =>
  async ({ number }, { finish }) =>
    finish((tx) => tx`insert into written (text) values (${sender + number})`);

relay
  .worker(
    {
      webhooks: {
        stripe: { "invoice.paid": write("stripe"), missed: null },
        mails: { "email.bounced": write("mails") },
      },
    },
    { onError: () => {} },
  )
  .start({ atOnce: 20 });

const receive = async (name, request) => {
  const answer = relay.jobs.webhooks[name](request);

  // The mistake that Dock is there for: to say yes, and to store it afterwards. With it, the proof has to fail.
  if (careless === "yes") {
    answer.catch(() => {
      // Nobody hears it, and that is the mistake.
    });

    return new Response();
  }

  return answer;
};

createServer(async (incoming, outgoing) => {
  try {
    const { status } = await receive(
      incoming.url.slice(1),
      new Request(`http://localhost${incoming.url}`, {
        method: "POST",
        headers: incoming.headers,
        body: Readable.toWeb(incoming),
        duplex: "half",
      }),
    );

    outgoing.writeHead(status).end();
  } catch {
    outgoing.writeHead(500).end();
  }
}).listen(Number(port), "127.0.0.1");
