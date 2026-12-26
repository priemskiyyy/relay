import { createJobId } from "src/testing/createJobId";
import { expect, test } from "vitest";
import { z } from "zod";

test("ids stand in the order in which they were given, also where the count passes the version", () => {
  const ids = [1, 2, 4_095, 4_096, 65_536, 2 ** 52].map(createJobId);

  expect(ids.toSorted()).toEqual(ids);
  expect(ids.map((id) => id.slice(0, 18))).toEqual([
    "00000000-0000-8001",
    "00000000-0000-8002",
    "00000000-0000-8fff",
    "00000000-0001-8000",
    "00000000-0010-8000",
    "01000000-0000-8000",
  ]);
});

test("other services take it for the UUID that it is", () => {
  for (const id of Array.from({ length: 50 }, (_, index) =>
    createJobId(index),
  )) {
    expect(z.uuid().parse(id)).toBe(id);
  }
});
