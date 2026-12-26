import { toSavableValue } from "src/utils/internal/toSavableValue";
import { toStored } from "src/utils/internal/toStored";
import { expect, test } from "vitest";

test("what a part keeps loses only what no database takes", () => {
  const given = {
    text: "a\u0000b",
    list: ["\ud800", 1, null],
    at: new Date(0),
    deep: { "k\u0000": true },
  };

  expect(toSavableValue(given)).toEqual({
    text: "a\ufffdb",
    list: ["\ufffd", 1, null],
    at: "1970-01-01T00:00:00.000Z",
    deep: { "k\ufffd": true },
  });
});

test("what would be lost is left as it is, and refused when it is stored", () => {
  const promise = Promise.resolve();
  const bytes = new Uint8Array(1);
  const day = new Date(Number.NaN);
  const kept = toSavableValue([promise, bytes, day]);

  expect(kept).toEqual([promise, bytes, day]);
  expect(() => toStored("mails", kept)).toThrow("for this Promise");
  expect(() => toStored("mails", toSavableValue(day))).toThrow(
    "this Date would come back as null",
  );
});
