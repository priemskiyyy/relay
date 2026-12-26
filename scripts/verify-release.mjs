import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { assertReleasable } from "./assertReleasable.mjs";
import { packages } from "./packages.mjs";

// Whether the release that somebody made on GitHub is the package that would be published. A tag names both: `relay-postgres-v0.1.0`.
//
//   RELEASE_TAG=relay-v0.1.0 RELEASE_PRERELEASE=false RELEASE_PRIVATE=false node scripts/verify-release.mjs

const {
  RELEASE_TAG: tag = "",
  RELEASE_PRERELEASE: prerelease,
  RELEASE_PRIVATE: isPrivate,
  GITHUB_OUTPUT: output,
} = process.env;

assert.equal(
  isPrivate,
  "false",
  "The repository is private. npm would refuse the proof of where the package was built, and nobody would be asked before it is published. See RELEASING.md.",
);

const toTag = ({ name, version }) => `${name.split("/").at(-1)}-v${version}`;
const found = packages.find(({ manifest }) => toTag(manifest) === tag);

assert(
  found !== undefined,
  `No package has the tag "${tag}". There are: ${packages.map(({ manifest }) => toTag(manifest)).join(", ")}`,
);

const { name, version } = found.manifest;

assertReleasable(found);
assert.equal(
  prerelease,
  `${version.includes("-")}`,
  `${version} and the mark "pre-release" on GitHub do not say the same.`,
);

// `pnpm pack` calls it so.
const file = `${name.replace("@", "").replace("/", "-")}-${version}.tgz`;

if (output !== undefined) {
  appendFileSync(output, `file=${file}\n`);
}

console.log(`${name} ${version} can be published as ${file}.`);
