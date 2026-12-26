import { setImmediate } from "node:timers/promises";
import { createShop } from "src/hooks/shop.fixture";
import { expect, test } from "vitest";
import { z } from "zod";

const input = JSON.stringify({ customer: "cus_1", total: 5 });

const args = [
  ...["hooks", "storm", "stripe", "invoice.paid", "-", "--json"],
  ...["--events", "40", "--times", "3", "--forged", "10", "--at-once", "7"],
];

const report = z.object({
  ok: z.boolean(),
  real: z.record(z.string(), z.number()),
  forged: z.record(z.string(), z.number()),
  troubles: z.array(z.string()),
});

const read = ({ output }: { output: string }) =>
  report.parse(JSON.parse(output));

test("each event is one job, and what is forged is refused", async () => {
  const { run, asked, relay } = createShop({ input });

  expect(read(await run(...args))).toEqual({
    ok: true,
    real: { queued: 40, duplicate: 80 },
    forged: { refused: 10 },
    troubles: [],
  });

  expect(asked).toHaveLength(130);
  expect(await relay.jobs.webhooks.failed()).toEqual([]);
});

test("speaks to a person too", async () => {
  const { run } = createShop({ input });

  const { isOk, output } = await run(
    ...["hooks", "storm", "stripe", "invoice.paid", "-", "--events", "5"],
  );

  expect(isOk).toBe(true);

  expect(output).toContain(
    "5 events of stripe, each 2 times, 50 at once: 5 queued, 5 duplicate",
  );

  expect(output).toContain("50 forged ones: 50 refused");
  expect(output).toContain("answers a second");
});

test("never more at once than you say", async () => {
  const isFull = Promise.withResolvers<null>();
  let seen = 0;
  let open = 0;
  let most = 0;

  const { run } = createShop({
    input,
    answer: async () => {
      seen += 1;
      open += 1;
      most = Math.max(most, open);

      if (open === 7) {
        isFull.resolve(null);
      }

      // The first one goes alone. The others wait here until seven are open, and then for whoever comes on top.
      if (seen > 1) {
        await isFull.promise;
        await setImmediate();
      }

      open -= 1;

      return Response.json({ answer: "queued" });
    },
  });

  await run(...args);

  expect(most).toBe(7);
});

test("a server that looks at no signature", async () => {
  const { run } = createShop({
    input,
    answer: async () => Response.json({ answer: "queued" }),
  });

  const { ok, troubles } = read(await run(...args));

  expect(ok).toBe(false);

  expect(troubles).toEqual([
    "Forged ones have to be refused, and only 0 were: 10 queued",
    "There are 120 jobs for 40 events, so 80 are done twice",
  ]);
});

test("a server that sometimes stores nothing", async () => {
  const { relay } = createShop();
  let count = 0;

  const { run } = createShop({
    input,
    answer: async (request) => {
      count += 1;

      if (count % 13 === 0) {
        return Response.json({ answer: "unavailable" }, { status: 503 });
      }

      return relay.jobs.webhooks.stripe(request);
    },
  });

  const { ok, troubles } = read(await run(...args));

  expect(ok).toBe(false);
  expect(troubles.join()).toContain("Not every real one was taken");
});

test("one that knows events which it never saw", async () => {
  const { relay } = createShop();
  let count = 0;

  const { run } = createShop({
    input,
    answer: async (request) => {
      count += 1;

      if (count > 1 && count < 5) {
        return Response.json({ answer: "duplicate" });
      }

      return relay.jobs.webhooks.stripe(request);
    },
  });

  const { troubles } = read(
    await run(...args, "--times", "1", "--forged", "0"),
  );

  expect(troubles).toEqual([
    "There are 37 jobs for 40 events, and 3 answers say that it was there already",
  ]);
});

test("many events about one customer are one look, and that is right", async () => {
  const { run } = createShop({ input });

  const { ok, real } = read(
    await run(
      ...["hooks", "storm", "stripe", "customer.subscription.updated", "-"],
      ...["--json", "--events", "20"],
    ),
  );

  expect(ok).toBe(true);
  expect(real).toEqual({ duplicate: 39, queued: 1 });
});

test("when the first one is not taken, the others stay here", async () => {
  const { run, asked } = createShop({ input, secret: "another-secret" });
  const { isOk, output } = await run(...args);

  expect(isOk).toBe(false);
  expect(output).toContain("another secret");
  expect(asked).toHaveLength(1);
});

test.each([
  ["--events", "0"],
  ["--events", "many"],
  ["--at-once", "1.5"],
  ["--times", "-1"],
  ["--times", "101"],
])("%s %s is told what is wrong", async (option, value) => {
  const { run, asked } = createShop({ input });
  const { isOk, output } = await run(...args, `${option}=${value}`);

  expect(isOk).toBe(false);
  expect(output).toContain(`${option} is a number`);
  expect(asked).toEqual([]);
});

test("only to this machine", async () => {
  const { run, asked } = createShop({ input });
  const { output } = await run(...args, "--to", "https://shop.example/");

  expect(output).toContain("is not this machine");
  expect(asked).toEqual([]);
});
