import { omit } from "src/utils/omit";
import { expect, test } from "vitest";

test("it leaves one place out, and changes nothing", () => {
  const json = { id: "evt_1", data: { object: { total: 5 }, old: 4 } };

  expect(omit(json, "data")).toEqual({ id: "evt_1" });
  expect(omit(json, "data", "object")).toEqual({
    id: "evt_1",
    data: { old: 4 },
  });
  expect(omit(json, "data", "object", "total")).toEqual({
    id: "evt_1",
    data: { object: {}, old: 4 },
  });
  expect(json).toEqual({ id: "evt_1", data: { object: { total: 5 }, old: 4 } });
});

test("what is not there is left out already, and what is no object has no fields", () => {
  expect(omit({ id: 1 }, "data", "object")).toEqual({ id: 1 });
  expect(omit({ id: 1, data: null }, "data", "object")).toEqual({ id: 1 });
  expect(omit(null, "data")).toEqual({});
  expect(omit("text", "data")).toEqual({});
});

test("a field that every object has is one of theirs", () => {
  const json: unknown = JSON.parse('{ "__proto__": { "a": 1 }, "b": 2 }');

  expect(omit(json, "__proto__")).toEqual({ b: 2 });
  expect(JSON.stringify(omit(json, "b"))).toBe('{"__proto__":{"a":1}}');
});
