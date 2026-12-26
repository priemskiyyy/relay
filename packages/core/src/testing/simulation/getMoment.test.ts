import { getMoment } from "src/testing/simulation/getMoment";
import { expect, test } from "vitest";

test("a moment is three times as long as a story, with a least and a most", () => {
  expect(getMoment(1)).toBe(250);
  expect(getMoment(200)).toBe(600);
  // Before the first story nobody knows how long one takes.
  expect(getMoment(Infinity)).toBe(2_500);
});
