import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { github } from "src/senders/github";
import { linear } from "src/senders/linear";
import { stripe } from "src/senders/stripe";
import { createWebhook } from "src/testing/createWebhook";
import type { EventInfo } from "src/types/EventInfo";
import { basic } from "src/utils/basic";
import { dock } from "src/utils/dock";
import { sender } from "src/utils/sender";
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";

const invoice = z.object({ total: z.number() });

const billing = stripe({
  secrets: ["whsec_new", "whsec_old"],
  events: { "invoice.paid": invoice },
});

/** An app that listens to invoices, and what its worker heard. */
const start = (sender = billing) => {
  const heard: { total: number; event: EventInfo }[] = [];
  const store = memory();
  const relay = new Relay({ store, jobs: { webhooks: dock({ sender }) } });

  const worker = relay.worker({
    webhooks: {
      sender: {
        "invoice.paid": async ({ total }, { event }) => {
          heard.push({ total, event });
        },
        missed: null,
      },
    },
  });

  return { receive: relay.jobs.webhooks.sender, worker, heard };
};

describe("createWebhook", () => {
  test("an event from last week leaves now, also when both times stand in the body", async () => {
    const heard: unknown[] = [];
    const store = memory();
    const at = new Date("2026-01-01T09:00:00Z");

    const sender = linear({
      secrets: ["only-for-tests"],
      events: { "Issue.create": z.object({ data: z.object({}) }) },
    });

    const relay = new Relay({ store, jobs: { webhooks: dock({ sender }) } });

    const request = await createWebhook(sender, {
      type: "Issue.create",
      data: { data: {} },
      at,
    });

    expect((await relay.jobs.webhooks.sender(request)).status).toBe(200);

    await relay
      .worker({
        webhooks: {
          sender: {
            "Issue.create": async (_, { event }) => {
              heard.push(event.at);
            },
          },
        },
      })
      .drain();

    expect(heard).toEqual([at]);
  });

  test("says once that it is JSON, whatever the sender writes", async () => {
    const acme = sender({
      proof: basic(),
      read: () => [],
      write: () => ({
        json: {},
        headers: { "Content-Type": "application/cloudevents+json" },
      }),
    });

    const request = await createWebhook(acme({ secrets: ["user:password"] }), {
      type: "order.paid",
      data: {},
    });

    expect(request.headers.get("content-type")).toBe(
      "application/cloudevents+json",
    );
  });

  test("writes what the door believes, with all that was said", async () => {
    const { receive, worker, heard } = start();
    const at = new Date("2026-01-01T09:00:00Z");

    const request = await createWebhook(billing, {
      type: "invoice.paid",
      data: { total: 20 },
      id: "evt_1",
      at,
    });

    expect((await receive(request)).status).toBe(200);
    await worker.drain();

    expect(heard).toEqual([
      { total: 20, event: { id: "evt_1", type: "invoice.paid", at } },
    ]);
  });

  test("a clone of it is the same event, and another one is not", async () => {
    const { receive, worker, heard } = start();
    const event = { type: "invoice.paid", data: { total: 20 } };
    const request = await createWebhook(billing, event);
    const other = await createWebhook(billing, event);

    for (const one of [request.clone(), request, other]) {
      await receive(one);
    }

    await worker.drain();

    expect(heard).toHaveLength(2);
  });

  test("one with a secret that the app does not have is refused", async () => {
    const { receive } = start();

    vi.spyOn(console, "error").mockImplementation(() => {});

    const request = await createWebhook(
      stripe({ secrets: ["whsec_of_somebody_else"] }),
      { type: "invoice.paid", data: { total: 20 } },
    );

    expect((await receive(request)).status).toBe(401);
  });

  test("it is a POST of JSON to the address that you say", async () => {
    const url = "https://app.test/webhooks/github";

    const request = await createWebhook(github({ secrets: ["a-secret"] }), {
      type: "issues.opened",
      data: { issue: { number: 1 } },
      url,
    });

    expect(request.method).toBe("POST");
    expect(request.url).toBe(url);
    expect(request.headers.get("content-type")).toBe("application/json");
    expect(request.headers.get("x-github-event")).toBe("issues");
    expect(await request.json()).toMatchObject({
      action: "opened",
      issue: { number: 1 },
    });
  });

  test("a sender without a secret can sign nothing, and says so", async () => {
    const nobody = { ...billing, secrets: [] };

    await expect(
      createWebhook(nobody, { type: "invoice.paid", data: {} }),
    ).rejects.toThrow("has no secret to sign with");
  });
});
