import { isSame } from "src/utils/internal/isSame";
import { expect, test } from "vitest";

const bytes = (...all: number[]) => Uint8Array.from(all);

test("only the same bytes are the same", () => {
  expect(isSame(bytes(1, 2), bytes(1, 2))).toBe(true);
  expect(isSame(bytes(1, 2), bytes(2, 1))).toBe(false);
});

test("one that is longer is another one, also with nothing but zeros after it", () => {
  expect(isSame(bytes(1, 0), bytes(1))).toBe(false);
  expect(isSame(bytes(1), bytes(1, 0))).toBe(false);
});
