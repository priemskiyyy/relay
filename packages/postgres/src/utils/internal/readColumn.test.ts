import { readColumn } from "src/utils/internal/readColumn";
import { expect, test } from "vitest";

test("a driver that reads a column in another way is told", () => {
  const row = { id: 1n, count: "2", fresh: "t", key: undefined };

  expect(() => readColumn.text(row, "id")).toThrow('bigint for "id"');
  expect(() => readColumn.number(row, "count")).toThrow('string for "count"');
  expect(() => readColumn.yes(row, "fresh")).toThrow('string for "fresh"');
  expect(() => readColumn.textOrNull(row, "key")).toThrow("undefined");
});
