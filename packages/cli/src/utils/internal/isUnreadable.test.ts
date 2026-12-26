import { isUnreadable } from "src/utils/internal/isUnreadable";
import { expect, test } from "vitest";

/** What this throws, as an app would throw it while it is loaded. */
const catchError = async (run: () => unknown) => {
  try {
    return await run();
  } catch (error) {
    return error;
  }
};

const createError = (code: string) =>
  Object.assign(new TypeError("no"), { code });

test("what Node cannot read may need a loader", async () => {
  const missing = "./nowhere.js";

  expect(isUnreadable(createError("ERR_UNKNOWN_FILE_EXTENSION"))).toBe(true);
  expect(isUnreadable(new SyntaxError("Unexpected token '<'"))).toBe(true);

  const error = await catchError(async () => {
    const loaded: unknown = await import(missing);

    return loaded;
  });

  expect(isUnreadable(error)).toBe(true);
});

test("a mistake of the app needs none", async () => {
  const mistakes = [
    () => new URL(""),
    async () => {
      await new Response("{ total: 20 }").json();
    },
    async () => {
      await new Response("").json();
    },
    () => {
      throw createError("ECONNREFUSED");
    },
    () => {
      throw new Error("Is the secret set?");
    },
  ];

  for (const mistake of mistakes) {
    const error = await catchError(mistake);

    expect(error).toBeInstanceOf(Error);
    expect(isUnreadable(error)).toBe(false);
  }

  expect(isUnreadable("no")).toBe(false);
});
