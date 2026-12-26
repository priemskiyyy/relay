import { dock } from "@priemskiyyy/dock";
import { stripe } from "@priemskiyyy/dock/stripe";
import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import type { MemoryTransaction } from "@priemskiyyy/relay/testing";
import { effect } from "@priemskiyyy/relay-effect";
import { Context, Effect } from "effect";
import { customer } from "src/customer";
import { expect, test } from "vitest";
import { z } from "zod";

class Tx extends Context.Service<Tx, MemoryTransaction>()("Tx") {}

class Shop extends Context.Service<
  Shop,
  {
    ids: Effect.Effect<string[]>;
    look: (id: string) => Effect.Effect<void>;
  }
>()("Shop") {}

const webhooks = dock({
  stripe: stripe({
    secrets: ["a-long-secret"],
    events: { "invoice.paid": z.object({ total: z.number() }) },
    follow: { customer },
  }),
});

test("with Effect, handlers and lists are effects, and take what they need from their layer", async () => {
  const seen: string[] = [];

  const { jobs, worker } = effect(
    new Relay({ store: memory(), jobs: { webhooks } }),
    { tx: Tx },
  );

  const program = Effect.gen(function* () {
    const { drain } = yield* worker(
      {
        webhooks: {
          stripe: {
            "invoice.paid": ({ total }, { event }) =>
              Effect.sync(() => {
                seen.push(`${event.id}: ${total}`);
              }),
            missed: () =>
              Effect.succeed([
                {
                  id: "evt_1",
                  type: "invoice.paid",
                  created: Date.UTC(2025, 11, 30) / 1_000,
                  data: { object: { total: 5, customer: "cus_1" } },
                },
              ]),
            follow: {
              customer: {
                look: ({ id }) => Effect.flatMap(Shop, (shop) => shop.look(id)),
                everyone: () => Effect.flatMap(Shop, ({ ids }) => ids),
              },
            },
          },
        },
      },
      { look: "1h" },
    );

    yield* Effect.promise(() =>
      jobs.webhooks.again({ since: new Date("2025-12-24T00:00:00Z") }),
    );
    yield* Effect.promise(drain);
  });

  const shop = Shop.of({
    ids: Effect.succeed(["cus_1", "cus_2"]),
    look: (id) =>
      Effect.sync(() => {
        seen.push(id);
      }),
  });

  await Effect.runPromise(
    Effect.scoped(program).pipe(Effect.provideService(Shop, shop)),
  );

  expect(new Set(seen)).toEqual(new Set(["evt_1: 5", "cus_1", "cus_2"]));
});
