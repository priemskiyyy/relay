import { forge } from "src/utils/internal/forge";
import { expect, test } from "vitest";

const now = 1_735_000_000_123;

test("changes the first letter of the signature, and not the time", () => {
  expect(
    forge(
      {
        "stripe-signature": "t=1735000000,v1=0a5257a869e7",
        "webhook-signature": "v1,K5oZfzN95Z9UVu1EsfQmfVNQhnkZ2pj9o9NDN/H/pI4=",
        "webhook-timestamp": "1735000000",
        "x-time": "1735000000123",
        "x-hub-signature-256": "sha256=757107ea0eb2",
        authorization: "Bearer a word: ok!",
      },
      now,
    ),
  ).toEqual({
    "stripe-signature": "t=1735000000,v1=1a5257a869e7",
    "webhook-signature": "v1,05oZfzN95Z9UVu1EsfQmfVNQhnkZ2pj9o9NDN/H/pI4=",
    "webhook-timestamp": "1735000000",
    "x-time": "1735000000123",
    "x-hub-signature-256": "sha256=057107ea0eb2",
    authorization: "xBearer a word: ok!",
  });
});

test("a secret that has only digits is no time", () => {
  expect(
    forge({ secret: "1234567890123456", old: "1234567890", pin: "1234" }, now),
  ).toEqual({ secret: "0234567890123456", old: "0234567890", pin: "x1234" });
});
