import { fromHex } from "src/utils/internal/fromHex";
import { expect, test } from "vitest";

test("hex is hex, in big letters and in small ones", () => {
  expect(fromHex("00ff")).toEqual(Uint8Array.from([0, 255]));
  expect(fromHex("00FF")).toEqual(Uint8Array.from([0, 255]));
});

test.each(["", "f", "fff", "zz", "0x", " ff", "ff\n"])(
  '"%s" is none',
  (text) => {
    expect(fromHex(text)).toBeNull();
  },
);
