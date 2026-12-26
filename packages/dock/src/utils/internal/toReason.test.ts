import { toReason } from "src/utils/internal/toReason";
import { expect, test } from "vitest";

test("whatever somebody throws has a text", () => {
  expect(toReason(new Error("the shop is down"))).toBe("the shop is down");
  expect(toReason(new TypeError())).toBe("TypeError");
  expect(toReason("no")).toBe("no");
  expect(toReason(undefined)).toBe("undefined");

  expect(toReason(Object.create(null))).toBe(
    "something was thrown that has no text",
  );
});
