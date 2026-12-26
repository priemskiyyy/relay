import { statSync } from "node:fs";
import type { ResolveHookSync } from "node:module";
import { pathToFileURL } from "node:url";
import type { Alias } from "src/types/internal/Alias";

const isFile = (url: URL) =>
  statSync(url, { throwIfNoEntry: false })?.isFile() === true;

/** `./relay` may be `relay.ts`, `relay.js`, or a folder with an index, and `./relay.js` may be `relay.ts`. */
const findFile = (specifier: string, parent: string) =>
  [
    specifier,
    `${specifier}.ts`,
    `${specifier}.js`,
    `${specifier}/index.ts`,
    `${specifier}/index.js`,
    specifier.replace(/\.js$/, ".ts"),
  ]
    .map((one) => new URL(one, parent))
    .find(isFile);

/** What the star stands for, or `null` when this alias is not meant. */
const findMiddle = (specifier: string, { start, end }: Alias) => {
  if (end === null) {
    if (specifier === start) {
      return "";
    }

    return null;
  }

  if (
    specifier.length < start.length + end.length ||
    !specifier.startsWith(start) ||
    !specifier.endsWith(end)
  ) {
    return null;
  }

  return specifier.slice(start.length, specifier.length - end.length);
};

const applyAliases = (specifier: string, aliases: Alias[]) =>
  aliases.flatMap((alias) => {
    const middle = findMiddle(specifier, alias);

    if (middle === null) {
      return [];
    }

    return alias.targets.map((target) => target.replace("*", () => middle));
  });

/** Lets Node import what was written for a bundler: files without their ending, and the `paths` of a tsconfig. Everything else is found as Node finds it. */
export const createResolve =
  (aliases: Alias[]): ResolveHookSync =>
  (specifier, context, next) => {
    const { parentURL: parent = "" } = context;

    if (!parent.startsWith("file:") || parent.includes("/node_modules/")) {
      return next(specifier, context);
    }

    if (/^\.{1,2}(?:\/|$)/.test(specifier)) {
      return next(findFile(specifier, parent)?.href ?? specifier, context);
    }

    for (const file of applyAliases(specifier, aliases)) {
      const found = findFile(pathToFileURL(file).href, parent);

      if (found !== undefined) {
        return next(found.href, context);
      }
    }

    return next(specifier, context);
  };
