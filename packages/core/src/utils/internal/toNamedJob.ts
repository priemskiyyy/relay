import type { NamedJob } from "src/types/internal/NamedJob";
import type { Job } from "src/types/Job";
import type { Schedule } from "src/types/Schedule";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";

export const toNamedJob = (
  path: string[],
  { "~relay": leaf }: Job | Schedule,
): NamedJob => {
  const place = { path, name: path.join("."), part: null };

  if (leaf.type === "job") {
    const { type, rules, isUnique } = leaf;

    return { ...place, type, rules, isUnique };
  }

  if (leaf.type === "schedule") {
    const { type, rules, when } = leaf;

    return { ...place, type, rules, when };
  }

  return assertUnreachable(leaf);
};
