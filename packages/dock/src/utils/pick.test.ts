import { pick } from "src/utils/pick";
import { expect, test } from "vitest";

test("it finds what they wrote, and nothing that every object has", () => {
  const json: unknown = JSON.parse('{ "data": { "id": 0 }, "list": ["a"] }');

  expect(pick(json, "data", "id")).toBe(0);
  expect(pick(json, "list", "0")).toBe("a");
  expect(pick(json)).toBe(json);

  for (const path of [
    ["constructor"],
    ["data", "toString"],
    ["data", "id", "toFixed"],
    ["list", "1"],
    ["missing", "id"],
  ]) {
    expect(pick(json, ...path), path.join(".")).toBeUndefined();
  }

  expect(pick(null, "id")).toBeUndefined();
});
