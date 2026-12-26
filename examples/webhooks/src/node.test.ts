import { createServer } from "node:http";
import { getRequestListener } from "@hono/node-server";
import { dock } from "@priemskiyyy/dock";
import { stripe } from "@priemskiyyy/dock/stripe";
import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { expect, test } from "vitest";
import { z } from "zod";

const SECRET = "whsec_a-test";

const sender = stripe({
  secrets: [SECRET],
  events: { "invoice.paid": z.unknown() },
});

const webhooks = dock(
  { stripe: sender },
  { largest: 1000, onReceive: () => {} },
);

const { jobs } = new Relay({ store: memory(), jobs: { webhooks } });

const receive = getRequestListener(jobs.webhooks.stripe);

const server = createServer((incoming, outgoing) => {
  receive(incoming, outgoing).catch(() => {
    outgoing.destroy();
  });
});

const listen = () =>
  new Promise<string>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" ? address?.port : address;

      resolve(`http://127.0.0.1:${port}`);
    });
  });

test("a server of Node receives webhooks", async () => {
  const home = await listen();

  const send = async (object: unknown) => {
    const body = JSON.stringify({
      id: "evt_1",
      type: "invoice.paid",
      created: 1_767_225_600,
      data: { object },
    });

    const headers = await sender.spec.proof.sign(
      { headers: new Headers(), body, now: Date.now() },
      SECRET,
    );

    const response = await fetch(home, { method: "POST", headers, body });

    return `${response.status} ${await response.text()}`;
  };

  expect(await send({ total: 20 })).toBe('200 {"answer":"queued"}');
  expect(await send({ total: 20 })).toBe('200 {"answer":"duplicate"}');
  expect(await send("x".repeat(1000))).toBe(
    '413 {"answer":"refused","reason":"too large"}',
  );

  server.close();
});
