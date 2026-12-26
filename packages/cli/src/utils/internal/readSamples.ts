import { pick } from "@priemskiyyy/dock";
import { CommandError } from "src/utils/internal/CommandError";

/** `null` when it is none. */
const parse = (text: string) => {
  try {
    const json: unknown = JSON.parse(text);

    return { json };
  } catch {
    return null;
  }
};

/** A list, also one page of a list as Stripe gives it, is many. */
const toMany = (json: unknown): unknown[] => {
  const page = pick(json, "data");

  if (Array.isArray(json)) {
    return json;
  }

  if (Array.isArray(page) && pick(json, "object") === "list") {
    return page;
  }

  return [json];
};

/** All that stands in a text: one value, a list of them, or one in each line. */
export const readSamples = (text: string, name: string) => {
  const lines = text.split("\n").filter((line) => line.trim() !== "");
  const inLines = lines.flatMap((line) => parse(line) ?? []);

  if (lines.length > 1 && inLines.length === lines.length) {
    return inLines.flatMap(({ json }) => toMany(json));
  }

  const whole = parse(text);

  if (whole === null) {
    // Not more than that: the error of JavaScript has a piece of the file in it, and that may be somebody's name or a secret.
    throw new CommandError(`${name} is no JSON.`);
  }

  return toMany(whole.json);
};
