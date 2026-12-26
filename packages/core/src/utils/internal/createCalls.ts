import type { Calls } from "src/types/Calls";
import type { Job } from "src/types/Job";
import type { Part } from "src/types/Part";
import type { RelayStore } from "src/types/RelayStore";
import type { Schedule } from "src/types/Schedule";
import type { Tree } from "src/types/Tree";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";
import { createCall } from "src/utils/internal/createCall";
import { createPartCall } from "src/utils/internal/createPartCall";
import { createScheduleCall } from "src/utils/internal/createScheduleCall";
import { isLeaf } from "src/utils/internal/isLeaf";
import { isPart } from "src/utils/internal/isPart";
import { toNamedJob } from "src/utils/internal/toNamedJob";

const createLeafCall = <Transaction>(
  store: RelayStore<Transaction>,
  path: string[],
  node: Job | Schedule | Part,
): object => {
  if (isPart(node)) {
    return createPartCall(store, { path, rules: node["~relay"].rules });
  }

  const job = toNamedJob(path, node);

  if (job.type === "job") {
    return createCall(store, job);
  }

  if (job.type === "schedule") {
    return createScheduleCall(store, job);
  }

  return assertUnreachable(job);
};

// A walk over the entries of a tree forgets which call belongs to which job. The overload says it again.
export function createCalls<T extends Tree, Transaction>(
  store: RelayStore<Transaction>,
  tree: T,
  path?: string[],
): Calls<T, Transaction>;

export function createCalls<Transaction>(
  store: RelayStore<Transaction>,
  tree: Tree,
  path: string[] = [],
): unknown {
  return Object.fromEntries(
    Object.entries(tree).map(([key, node]): [string, unknown] => {
      const here = [...path, key];

      if (isLeaf(node)) {
        return [key, createLeafCall(store, here, node)];
      }

      return [key, createCalls(store, node, here)];
    }),
  );
}
