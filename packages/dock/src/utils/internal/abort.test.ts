import type { PartOrder, PartTools, Tools } from "@priemskiyyy/relay";
import { stripe } from "src/senders/stripe";
import type { Handles } from "src/types/internal/Handles";
import type { Hands } from "src/types/internal/Hands";
import type { LooseHandle } from "src/types/internal/LooseHandle";
import { follow } from "src/utils/follow";
import { createEveryoneWork } from "src/utils/internal/createEveryoneWork";
import { createPatience } from "src/utils/internal/createPatience";
import { createSearchWork } from "src/utils/internal/createSearchWork";
import { expect, test } from "vitest";
import { z } from "zod";

// Relay gives up a try that takes too long, and begins the next one. The old one cannot be stopped from outside, so it has to look.

const sender = stripe({
  secrets: ["a-long-secret"],
  events: { "invoice.paid": z.unknown() },
  follow: {
    customer: follow({ on: ["*"], data: z.unknown(), id: () => null }),
  },
});

/** Runs one try that is aborted while the app still reads its list. */
const abort = async (
  create: (
    part: PartTools<object>,
    hands: Hands<object>,
  ) => (input: unknown, tools: Tools<object>) => Promise<void>,
  input: object,
  item: unknown,
) => {
  const stop = new AbortController();
  const added: PartOrder[] = [];

  const list: LooseHandle = async function* () {
    yield item;
    stop.abort(new Error("too slow"));
  };

  const handles: Handles = new Map([
    [
      "stripe",
      {
        sender,
        events: new Map(),
        topics: new Map([["customer", { look: list, everyone: list }]]),
        missed: list,
      },
    ],
  ]);

  const part: PartTools<object> = {
    add: async (orders) => {
      added.push(...orders);

      return [];
    },
    now: async () => 0,
  };

  const work = create(part, { handles, patience: createPatience(part) });

  await expect(
    work(input, {
      job: { id: "1", attempt: 1, isLast: false },
      signal: stop.signal,
      finish: async (save) => {
        await save({});
      },
      later: () => {
        throw new Error("later");
      },
      fail: (reason) => {
        throw new Error(reason);
      },
    }),
  ).rejects.toThrow("too slow");

  expect(added).toEqual([]);
};

test("`everyone` orders nothing after its timeout", () =>
  abort(createEveryoneWork, { sender: "stripe", topic: "customer" }, "cus_1"));

test("a search stores nothing after its timeout, and orders no next one", () =>
  abort(
    (part, hands) =>
      createSearchWork(part, {
        hands,
        place: { again: "1d", keep: "90d", largest: 1, tell: () => {} },
      }),
    { sender: "stripe", since: 0, types: ["invoice.paid"], isExtra: false },
    { id: "evt_1", type: "invoice.paid" },
  ));
