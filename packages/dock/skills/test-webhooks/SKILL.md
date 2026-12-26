---
name: test-webhooks
description: "Use when testing the webhooks of an app that uses @priemskiyyy/dock: sending signed events in a test with `receive`, proving that the order does not matter with `anyOrder` or `storm`, lost events, retries with `attack`, or trying a webhook on a server that runs on this machine."
metadata:
  library: "@priemskiyyy/dock"
sources:
  - src/testing/anyOrder.ts
  - src/testing/storm.ts
  - priemskiyyy/relay:docs/webhook-testing.md
requires:
  - take-webhooks
---

# Testing webhooks

## Rules

- Use `simulate` of `@priemskiyyy/relay/testing` with the real `work` of the app and fake services. No server, no mocks of Dock, and a database only for the SQL of the app.
- Send with `app.receive.webhooks.<sender>(type, data)`. It signs and goes through the real door. Never call a handler yourself.
- When the app asks for what stands around an event, say it in the third argument: `{ event: { envelope: { account: "acct_1" } } }`. It does not compile without it.
- Everything that follows somebody gets one `anyOrder` test. Without it nobody knows whether the order matters.
- The fake of the sender's API answers how it is **at the end** of the story, whatever the events say. That is what a real one does. Then one event of many is enough to be right, so also tell `anyOrder` with a single event: only there an `everyone` that finds nobody is noticed.
- A copy in `anyOrder` and `storm` has the id of the first one. What is done once for each `event.id` is done once.
- The time of a simulation begins with 1 January 2026, and `Date.now()` is not part of it. Where the code reads the clock: `vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00Z") })`.
- For a test of the real server: `createWebhook(sender, { type, data, url })` of `@priemskiyyy/dock/testing` answers with a signed `Request`. Never sign by hand. Send `request.clone()` to have the same event twice.
- `receive` always signs. A refusal needs a request of your own: `app.jobs.webhooks.stripe(new Request(url, { method: "POST", body }))`, and its answer has the status.
- Never use a real secret, and never send a made up event to a real address.
- When `anyOrder` fails, the code saves what an event said. Move it to `follow`. Never sort by `event.at`, and never leave the story out.

## The four tests of a webhook

```ts
import { anyOrder } from "@priemskiyyy/dock/testing";
import { simulate } from "@priemskiyyy/relay/testing";

const start = () => simulate(relay, { world, work });

test("done once, however often it comes", async () => {
  const { receive, run, world } = start();

  await receive.webhooks.stripe("invoice.paid", invoice, { times: 3 });
  await run();

  expect(world.sent.size).toBe(1);
});

test("right in every order, twice, and with one lost", () =>
  anyOrder(start, {
    events: {
      created: ({ receive }) =>
        receive.webhooks.stripe("customer.subscription.created", about),
      canceled: ({ receive }) =>
        receive.webhooks.stripe("customer.subscription.deleted", about),
    },
    check: ({ world }) => expect(world.plans.get("cus_1")).toBe("free"),
  }));

test("whatever goes wrong, once", () =>
  start().attack({
    act: ({ receive }) => receive.webhooks.stripe("invoice.paid", invoice),
    check: ({ world }) => expect(world.sent.size).toBe(1),
    troubles: 1,
  }));

test("found when it never came", async () => {
  const { advance, world } = start();

  await advance("25h");
  world.listed.push(lostEvent);
  await advance("2d");

  expect(world.sent.size).toBe(1);
});
```

- More than six events, or longer stories: `storm`, with `stories` and `seed`. Write the seed of a failure into the test.
- An event that nobody can ask for later: `lost: "never"`.
- A fake database puts the way back into `tx.undo`, so that a transaction that fails leaves nothing. In a simulation the transaction is a `MemoryTransaction` of `@priemskiyyy/relay/testing`, whatever the real store has. So the fake takes `tx: TransactionSql | MemoryTransaction` (or the client of your store), and asks `if ("undo" in tx)` first.
- To test the SQL of the app too: `simulate(relay, { world, work, tx: "real" })`. Then the database of the relay begins the `tx` of `finish`, and the jobs still wait in memory. The app must point to a database for tests. Empty its tables first in `act` of `attack`, and in `before` of `anyOrder` and `storm`, because each story needs an empty one. Give the handlers their database through the world too, as in `world: () => ({ db })`: an attack only breaks what goes through the world, and a file that imports `sql` does not.

## On a server that runs on this machine

`@priemskiyyy/relay-cli` has the command. It reads `relay.config.ts` beside the `package.json`:

```ts
export { relay } from "./src/relay";

/** Where the server listens. The name of the sender comes behind it. Without this line, say it with --to. */
export const address = "http://localhost:3000/webhooks";
```

Every command answers a program with `--json`, and asks nothing then.

- `relay hooks send stripe invoice.paid ./paid.json`: one signed event through the real door. It says what is wrong and what to do. The file has what stands in the data, or the whole event. When the app asks for an `envelope` and the file has only the data: `--envelope around.json`.
- `relay hooks storm stripe invoice.paid ./paid.json --events 1000`: copies and forged ones too. Ends with 1 when an event was taken twice or a forged one was believed. The jobs are real, so a worker does them, or they wait in the table.
- `relay hooks learn invoice.paid ./events.json --only customer,total`: the schema of real events.

Start it from the project (`pnpm exec relay`, `bun run --bun relay`), and never with `npx relay` or `bunx relay`: when it is not installed, they fetch a package of somebody else. It refuses every other machine, and there is no switch for that.
