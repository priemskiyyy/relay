import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { workspace } from "./packages.mjs";

/** Whether the changelog and the page on npm of this package know of its version. */
export const assertReleasable = ({ directory, manifest }) => {
  const { name, version } = manifest;

  assert(version !== "0.0.0", `${name} has no version yet.`);

  const heading = `## ${name} ${version} - `;

  const entry = readFileSync(path.join(workspace, "CHANGELOG.md"), "utf8")
    .split("\n")
    .find((line) => line.startsWith(heading));

  assert(entry !== undefined, `CHANGELOG.md has no "${heading}<date>".`);
  assert.match(
    entry.slice(heading.length),
    /^\d{4}-\d{2}-\d{2}$/,
    `CHANGELOG.md has no date for ${name} ${version}.`,
  );

  const readme = path.join(directory, "README.md");

  assert.doesNotMatch(
    readFileSync(path.join(workspace, readme), "utf8"),
    /not released yet/i,
    `${readme} says that ${name} is not released yet, and npm would show it beside ${version}.`,
  );
};
