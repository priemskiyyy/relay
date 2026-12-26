import type { NamedJob } from "src/types/internal/NamedJob";
import type { Tree } from "src/types/Tree";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";
import { isLeaf } from "src/utils/internal/isLeaf";
import { isPart } from "src/utils/internal/isPart";
import { listPartJobs } from "src/utils/internal/listPartJobs";
import { toNamedJob } from "src/utils/internal/toNamedJob";

/** Together with a key of 500 characters it still fits into an index. */
const LONGEST_NAME = 200;

const walk = (tree: Tree, path: string[]): NamedJob[] =>
  Object.entries(tree).flatMap(([key, node]) => {
    const here = [...path, key];

    if (!isLeaf(node)) {
      return walk(node, here);
    }

    if (isPart(node)) {
      return listPartJobs(here, node["~relay"].rules);
    }

    return [toNamedJob(here, node)];
  });

const assertName = (name: string) => {
  if (name.length > LONGEST_NAME) {
    throw createConfigurationError(
      `"${name}" is longer than ${LONGEST_NAME} characters.`,
    );
  }
};

/** Every job of the tree under the name that is stored. A name belongs to one job, or work would go to the wrong handler. */
export const listJobs = (tree: Tree) => {
  const jobs = walk(tree, []);
  const owners = new Map<string, string>();

  const names = jobs.flatMap(({ name: owner, rules }) =>
    [owner, ...rules.was].map((name) => ({ name, owner })),
  );

  for (const { name, owner } of names) {
    const other = owners.get(name);

    assertName(name);

    if (other !== undefined) {
      throw createConfigurationError(
        `"${name}" is a name of ${other} and of ${owner}. A name belongs to one job, also in \`was\`.`,
      );
    }

    owners.set(name, owner);
  }

  return jobs;
};
