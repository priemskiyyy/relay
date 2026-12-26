import { testSender } from "@priemskiyyy/dock/testing";
import { acme } from "src/acme";
import { describe, test } from "vitest";

describe("acme", () => {
  testSender({
    test,
    create: (secrets) => acme({ secrets }),
    secrets: ["one-long-secret", "two-long-secret"],
    event: { type: "order.paid", data: { total: 5 } },
    // It says when it signed, so an old request is refused.
    isTimed: true,
  });
});
