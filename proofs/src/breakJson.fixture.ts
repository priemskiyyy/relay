import fc from "fast-check";

type Edit = {
  /** Which way to go at each step, among as many as there are. */
  way: number[];
  key: string;
  value: unknown;
  kind: "change" | "add" | "remove";
};

/** What nobody expects there. */
const strange = fc.oneof(
  fc.jsonValue(),
  fc.constantFrom<unknown>(
    ...[null, "", 0, -1, 1e300, 9_007_199_254_740_991, true, [], {}],
    ...[" ", "\u0000", "\ud83d", "__proto__", "9".repeat(400)],
    ...["2026-13-45T99:00:00Z", "constructor", [[[]]], { type: {} }],
  ),
);

const edit: fc.Arbitrary<Edit> = fc.record({
  way: fc.array(fc.nat(20), { maxLength: 5 }),
  key: fc.constantFrom(
    "id",
    "type",
    "data",
    "event",
    "action",
    "__proto__",
    "x",
  ),
  value: strange,
  kind: fc.constantFrom("change", "change", "add", "remove"),
});

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

/** One place in it is another one afterwards. */
const editJson = (json: unknown, { way, ...rest }: Edit): unknown => {
  const { key, value, kind } = rest;
  const [first = 0, ...more] = way;

  if (!isObject(json)) {
    return value;
  }

  const entries: [string, unknown][] = Object.entries(json);
  const at = first % Math.max(entries.length, 1);

  const next = entries.flatMap(([name, inside], index): typeof entries => {
    if (index !== at || (way.length === 0 && kind === "add")) {
      return [[name, inside]];
    }

    if (more.length > 0 && isObject(inside)) {
      return [[name, editJson(inside, { way: more, ...rest })]];
    }

    if (kind === "remove") {
      return [];
    }

    return [[name, value]];
  });

  if (kind === "add") {
    next.push([key, value]);
  }

  if (Array.isArray(json)) {
    return next.map(([, one]) => one);
  }

  return Object.fromEntries(next);
};

/** Mostly a little wrong, sometimes very, and now and then right. */
export const breakJson: fc.Arbitrary<(json: unknown) => unknown> = fc
  .array(edit, { maxLength: 4 })
  .map((edits) => (json) => edits.reduce(editJson, json));
