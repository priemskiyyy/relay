import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Alias } from "src/types/internal/Alias";
import { CommandError } from "src/utils/internal/CommandError";
import { isObject } from "src/utils/internal/isObject";
import { readField } from "src/utils/internal/readField";
import { toMessage } from "src/utils/internal/toMessage";

/** A text, or a comment. Only the text stays. */
const COMMENTS = /("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;

/** A text, or a comma before a bracket. Only the text stays. */
const COMMAS = /("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g;

const isFile = (file: string) =>
  statSync(file, { throwIfNoEntry: false })?.isFile() === true;

const parse = (file: string): unknown => {
  const text = readFileSync(file, "utf8")
    .replace(/^\uFEFF/, "")
    .replaceAll(COMMENTS, "$1")
    .replaceAll(COMMAS, "$1");

  // An empty one is allowed, and says nothing.
  if (text.trim() === "") {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch (error) {
    throw new CommandError(`${file} cannot be read: ${toMessage(error)}`, {
      cause: error,
    });
  }
};

const toList = (value: unknown): string[] =>
  [value].flat().filter((one) => typeof one === "string");

const toAliases = (
  paths: { [name: string]: unknown },
  toPath: (target: string) => string,
) =>
  Object.entries(paths)
    .map(([pattern, targets]): Alias => {
      const [start = "", end = null] = pattern.split("*");

      return {
        start,
        end,
        targets: toList(targets).map(toPath),
      };
    })
    // The one that says most about a name is meant, as in TypeScript.
    .toSorted((a, b) => b.start.length - a.start.length);

/** `home` is the folder of the first one, which a parent calls `${configDir}`. */
const readFrom = (name: string, home: string): Alias[] => {
  const file = [name, `${name}.json`].find(isFile);

  if (file === undefined) {
    return [];
  }

  const json = parse(file);
  const options = readField(json, "compilerOptions");
  const paths = readField(options, "paths");
  const folder = path.dirname(file);

  if (isObject(paths)) {
    const [base = "."] = toList(readField(options, "baseUrl"));

    const toPath = (from: string, target: string) =>
      path.resolve(
        from,
        target.replace("${configDir}", () => home),
      );

    return toAliases(paths, (target) => toPath(toPath(folder, base), target));
  }

  const inherited = toList(readField(json, "extends")).map((parent) => {
    // A tsconfig out of a package knows nothing about the folders of this app.
    if (!parent.startsWith(".")) {
      return [];
    }

    return readFrom(path.resolve(folder, parent), home);
  });

  // The last one wins, as in TypeScript.
  return inherited.findLast((aliases) => aliases.length > 0) ?? [];
};

/** The `paths` of the tsconfig in this folder, or of one that it extends. */
export const readAliases = (folder: string) =>
  readFrom(path.join(folder, "tsconfig.json"), folder);
