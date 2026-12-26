import type { Job } from "src/types/Job";
import type { Part } from "src/types/Part";
import type { Schedule } from "src/types/Schedule";
import type { Tree } from "src/types/Tree";

export const isLeaf = (
  node: Job | Schedule | Part | Tree,
): node is Job | Schedule | Part => Object.hasOwn(node, "~relay");
