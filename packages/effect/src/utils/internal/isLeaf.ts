import type { Job, Part, Schedule, Tree } from "@priemskiyyy/relay";

/** Whether this is work, and not a group of it. */
export const isLeaf = (
  node: Job | Schedule | Part | Tree,
): node is Job | Schedule | Part => Object.hasOwn(node, "~relay");
