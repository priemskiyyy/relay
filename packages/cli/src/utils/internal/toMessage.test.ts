import { toMessage } from "src/utils/internal/toMessage";
import { expect, test } from "vitest";

test("every error says something", () => {
  // This is what Node throws when nobody listens at any address of a host.
  const refused = new AggregateError([
    new Error("::1"),
    new Error("127.0.0.1"),
  ]);

  Object.assign(refused, { code: "ECONNREFUSED" });

  expect(toMessage(refused)).toBe("ECONNREFUSED");
  expect(toMessage(new Error("no such table"))).toBe("no such table");
  expect(toMessage(new RangeError(""))).toBe("RangeError");
  expect(toMessage("a text")).toBe("a text");
  expect(toMessage(undefined)).toBe("undefined");

  // Drizzle and `fetch` say only that they failed, and their cause says why.
  expect(
    toMessage(
      new Error("Failed query: select\n1", {
        cause: new TypeError("fetch failed", { cause: refused }),
      }),
    ),
  ).toBe("Failed query: select: fetch failed: ECONNREFUSED");
  expect(toMessage(new Error("why", { cause: "nobody knows" }))).toBe("why");
});
