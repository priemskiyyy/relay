import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { whatsapp } from "src/senders/whatsapp";
import type { DockOptions } from "src/types/DockOptions";
import { bare } from "src/utils/bare";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { createRequest } from "src/utils/createRequest.fixture";
import { dock } from "src/utils/dock";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { describe, expect, test } from "vitest";
import { z } from "zod";

const secrets = ["a-long-secret"];

/** One that signs no id, so an event is known by what it says. It tries for two days. */
const nameless = sender({
  proof: bare({ header: "x-signature", as: "hex" }),
  triesFor: "2d",
  read: ({ json }) => [{ id: null, type: "ring", at: null, data: json }],
  write: ({ data }) => ({ json: data }),
});

/** Says what became of the same request, now and after some time. */
const ring = async (wait: `${number}h`, options: DockOptions = {}) => {
  const bell = nameless({ secrets, events: { ring: z.unknown() } });
  const webhooks = dock({ bell }, options);

  const app = simulate(new Relay({ store: memory(), jobs: { webhooks } }), {
    world: () => ({}),
    work: () => ({ webhooks: { bell: { ring: async () => {} } } }),
  });

  const answers: unknown[] = [];

  const send = async () => {
    const answer = await app.jobs.webhooks.bell(await createRequest(bell, {}));

    answers.push(await answer.json());
  };

  await send();
  await app.advance("1h");
  await send();
  await app.advance(wait);
  await send();

  return answers.slice(1);
};

describe("an event without an id of its own", () => {
  test("is known by what it says for as long as they try, and after that it is another one", async () => {
    expect(await ring("40h")).toEqual([
      { answer: "duplicate" },
      { answer: "duplicate" },
    ]);

    expect(await ring("50h")).toEqual([
      { answer: "duplicate" },
      { answer: "queued" },
    ]);
  });

  test("is forgotten earlier when everything is", async () => {
    expect(await ring("30h", { keep: "1d", again: "1h" })).toEqual([
      { answer: "duplicate" },
      { answer: "queued" },
    ]);
  });
});

/** One that reads what stands there, and says an empty word as readily as any other. */
const careless = sender({
  proof: bare({ header: "x-signature", as: "hex" }),
  read: ({ json, headers }) => [
    {
      id: headers.get("x-id"),
      type: headers.get("x-kind") ?? "ring",
      at: null,
      data: json,
    },
  ],
  write: ({ data }) => ({ json: data }),
});

describe("an empty word", () => {
  const start = () => {
    const bell = careless({ secrets, events: { ring: z.unknown() } });
    const webhooks = dock({ bell }, { onReceive: () => {} });
    const relay = new Relay({ store: memory(), jobs: { webhooks } });

    return async (json: object, headers: { [name: string]: string }) => {
      const request = await createRequest(bell, json, { headers });
      const answer = await relay.jobs.webhooks.bell(request);
      const said: unknown = await answer.json();

      return said;
    };
  };

  test("is no id, or all events without one would be the same", async () => {
    const send = start();
    const none = { "x-id": "" };

    expect(await send({ ring: 1 }, none)).toEqual({ answer: "queued" });
    expect(await send({ ring: 2 }, none)).toEqual({ answer: "queued" });
    expect(await send({ ring: 2 }, none)).toEqual({ answer: "duplicate" });
  });

  test("is no type, so nobody knows what to do with the event", async () => {
    expect(await start()({ ring: 1 }, { "x-kind": "" })).toEqual({
      answer: "refused",
      reason: "unreadable",
    });
  });
});

test("an event whose type is no text is refused, so that they send it again when you have repaired it", async () => {
  const open = callUntyped(sender, {
    proof: bare({ header: "x-signature", as: "hex" }),
    read: ({ json }: { json: unknown }) => [
      { id: "1", type: pick(json, "kind"), at: null, data: json },
    ],
    write: ({ data }: { data: unknown }) => ({ json: data }),
  });

  const bell = open({ secrets, events: { ring: z.unknown() } });
  const webhooks = dock({ bell }, { onReceive: () => {} });
  const relay = new Relay({ store: memory(), jobs: { webhooks } });

  const send = async (json: object) => {
    const answer = await relay.jobs.webhooks.bell(
      await createRequest(bell, json),
    );

    return answer.status;
  };

  expect(await send({ kind: "ring" })).toBe(200);
  expect(await send({ kind: 7 })).toBe(400);
  expect(await send({ kind: null })).toBe(400);
  expect(await send({})).toBe(400);
});

test("two events of one kind in one request are two, and the request that comes again is one", async () => {
  const done: unknown[] = [];

  const mine = whatsapp({
    secrets,
    verifyToken: "word",
    events: { message_template_status_update: z.unknown() },
  });

  const webhooks = dock({ whatsapp: mine });
  const relay = new Relay({ store: memory(), jobs: { webhooks } });

  const worker = relay.worker({
    webhooks: {
      whatsapp: {
        message_template_status_update: async (data) => {
          done.push(data);
        },
      },
    },
  });

  const change = (id: number, event: string) => ({
    field: "message_template_status_update",
    value: { message_template_id: id, event },
  });

  const json = {
    entry: [{ changes: [change(1, "APPROVED"), change(2, "REJECTED")] }],
  };

  await relay.jobs.webhooks.whatsapp(await createRequest(mine, json));
  await relay.jobs.webhooks.whatsapp(await createRequest(mine, json));
  await worker.drain();

  expect(done).toHaveLength(2);
});
