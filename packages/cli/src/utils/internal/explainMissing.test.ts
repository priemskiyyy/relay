import { openShop } from "src/testing/openShop.fixture";
import { afterAll, expect, test } from "vitest";

const { sql, type } = await openShop("missing");

afterAll(() => sql.end());

test("why a key finds nothing depends on when it is free again", async () => {
  for (const [name, reason] of [
    ["mails.letter", "it is done and forgotten."],
    [
      "mails.welcome",
      "it has started: its key is free then, and only its id finds it.",
    ],
    [
      "mails.reminder",
      "it is over: its key is free then, and only its id finds it.",
    ],
    [
      "webhooks",
      "its key is free again: only its id finds it then. The key of a webhook begins with its sender: `stripe:evt_1`, and `stripe.customer:cus_1` for one whom you follow.",
    ],
  ] satisfies [string, string][]) {
    expect(await type(["why", name, "x"])).toEqual([
      `${name} has none with the key or the id "x". It was never ordered, or its transaction was rolled back, or ${reason}`,
      "ends with 1",
    ]);
  }
});
