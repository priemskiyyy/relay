import { createShop } from "src/hooks/shop.fixture";
import { expect, test } from "vitest";

const url = "https://shop.example/webhooks";

const check = (sender: string, input: unknown) =>
  createShop({ input: JSON.stringify(input) }).run("hooks", "check", sender);

test("all that you listen to is switched on", async () => {
  expect(
    await check("stripe", {
      object: "list",
      data: [{ url, status: "enabled", enabled_events: ["*"] }],
    }),
  ).toEqual({
    code: 0,
    isOk: true,
    output: `${url}: everything you listen to is switched on.`,
  });
});

test("what is missing, and what nobody listens to", async () => {
  expect(
    await check("stripe", {
      url,
      enabled_events: ["customer.subscription.updated", "charge.updated"],
    }),
  ).toEqual({
    code: 1,
    isOk: false,
    output: `${url}: not switched on, and you wait for it: invoice.paid
${url}: of customer.subscription.* only these are switched on: customer.subscription.updated. Are these all that you need?
${url}: switched on, and nobody listens: charge.updated`,
  });
});

test("nothing of a whole topic is switched on", async () => {
  const { output } = await check("stripe", {
    url,
    enabled_events: ["invoice.paid", "customer.created"],
  });

  expect(output).toContain("you wait for it: customer.subscription.*");
});

test("of a whole topic only some are switched on, and nobody here knows whether these are all", async () => {
  const { code, output } = await check("stripe", {
    url,
    enabled_events: ["invoice.paid", "customer.subscription.trial_will_end"],
  });

  expect(code).toBe(0);

  expect(output).toBe(
    `${url}: of customer.subscription.* only these are switched on: customer.subscription.trial_will_end. Are these all that you need?`,
  );
});

test.each([
  ["stripe", { url, status: "disabled", enabled_events: ["*"] }],
  ["github", { config: { url }, active: false, events: ["issues"] }],
])(
  "an address at %s that is switched off gets nothing",
  async (sender, address) => {
    expect(await check(sender, [address])).toEqual({
      code: 1,
      isOk: false,
      output: `${url}: this address is switched off, so nothing comes.`,
    });
  },
);

test("GitHub switches on whole kinds", async () => {
  expect(
    await check("github", [
      { config: { url }, events: ["issues", "issue_comment"] },
    ]),
  ).toEqual({
    code: 0,
    isOk: true,
    output: `${url}: everything you listen to is switched on.
${url}: switched on, and nobody listens: issue_comment`,
  });
});

test("one of several addresses is enough", async () => {
  const { isOk } = await check("github", [
    { config: { url }, events: ["push"] },
    { config: { url }, events: ["issues"] },
  ]);

  expect(isOk).toBe(true);
});

test("no address at all", async () => {
  const { isOk, output } = await check("stripe", { object: "list", data: [] });

  expect(isOk).toBe(false);
  expect(output).toContain("stripe webhook_endpoints list");
});
