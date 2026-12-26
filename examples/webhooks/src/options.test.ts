import { dock } from "@priemskiyyy/dock";
import type { Note } from "@priemskiyyy/dock";
import { stripe } from "@priemskiyyy/dock/stripe";
import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { expect, test, vi } from "vitest";
import { z } from "zod";

const alarm = vi.fn<(text: string) => void>();
const count = vi.fn<(answer: Note["answer"]) => void>();

const senders = {
  stripe: stripe({
    secrets: ["the-new-secret", "the-old-secret"],
    events: { "invoice.paid": z.object({ total: z.number() }) },
  }),
};

test("what you hear, and what you can say", async () => {
  const webhooks = dock(senders, {
    onReceive: (note) => {
      count(note.answer);

      if (note.answer === "found") {
        alarm(`${note.sender} never delivered ${note.event.id}`);
      }

      if (note.answer === "unavailable") {
        alarm(`${note.sender} has to send again: ${note.error}`);
      }
    },
    again: "6h",
    keep: "30d",
    largest: 5_000_000,
  });

  const event = {
    id: "evt_1",
    type: "invoice.paid",
    created: Date.UTC(2025, 11, 30) / 1_000,
    data: { object: { total: 5 } },
  };

  const app = simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
    world: () => ({}),
    work: () => ({
      webhooks: {
        stripe: { "invoice.paid": async () => {}, missed: () => [event] },
      },
    }),
  });

  const { jobs } = app;

  // After a long outage, or to do what came before Dock was there.
  await jobs.webhooks.again({ since: new Date("2025-12-24T00:00:00Z") });

  await app.run();

  expect(count.mock.calls).toEqual([["found"]]);
  expect(alarm.mock.calls).toEqual([["stripe never delivered evt_1"]]);
});

test("a shape that changed is kept, and done after the fix", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { webhooks: dock(senders) },
  });

  const app = simulate(relay, {
    world: () => ({}),
    work: () => ({
      webhooks: { stripe: { "invoice.paid": async () => {}, missed: null } },
    }),
  });

  // It is on its way as JSON, and there this is `null`.
  await app.receive.webhooks.stripe("invoice.paid", { total: Number.NaN });
  await app.run();

  const { jobs } = app;
  const failed = await jobs.webhooks.failed();

  expect(failed[0]?.reason).toContain("stripe changed the shape of");

  await jobs.webhooks.replay();
});
