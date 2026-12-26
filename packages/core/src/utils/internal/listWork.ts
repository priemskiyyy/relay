import type { Handlers } from "src/types/Handlers";
import type { LooseHandler } from "src/types/internal/LooseHandler";
import type { LooseHandlers } from "src/types/internal/LooseHandlers";
import type { Work } from "src/types/internal/Work";
import type { PartRules } from "src/types/PartRules";
import type { RelayStore } from "src/types/RelayStore";
import type { Tree } from "src/types/Tree";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";
import { createPartTools } from "src/utils/internal/createPartTools";
import { listJobs } from "src/utils/internal/listJobs";

const isHandler = <Transaction>(
  value: unknown,
): value is LooseHandler<Transaction> => typeof value === "function";

const isGroup = <Transaction>(
  value: unknown,
): value is LooseHandlers<Transaction> =>
  typeof value === "object" && value !== null;

const findHandler = <Transaction>(
  handlers: LooseHandlers<Transaction>,
  path: string[],
) =>
  path.reduce<
    LooseHandler<Transaction> | LooseHandlers<Transaction> | undefined
  >((group, key) => {
    if (!isGroup<Transaction>(group)) {
      return undefined;
    }

    const found = group[key];

    if (!isHandler<Transaction>(found)) {
      return found;
    }

    // A handler may be the method of a class, and needs its `this`.
    return (input, tools) => Reflect.apply(found, group, [input, tools]);
  }, handlers);

/** A part makes the handlers of all its jobs at once, from all that it was given, so what they share is shared. */
const createPartReader = <Transaction>(store: RelayStore<Transaction>) => {
  const made = new Map<string, { [name: string]: LooseHandler<Transaction> }>();

  return (
    { path, rules }: { path: string[]; rules: PartRules },
    given: unknown,
  ) => {
    const name = path.join(".");

    const handlers =
      made.get(name) ??
      rules.handle<Transaction>(given, createPartTools(store, { path, rules }));

    made.set(name, handlers);

    return handlers;
  };
};

// The tree checks each handler against its own job. In one list they are only functions, and each is given what the schema of the same job has read.
export function listWork<T extends Tree, Transaction>(
  tree: T,
  handlers: Handlers<T, Transaction>,
  store: RelayStore<Transaction>,
): Work<Transaction>[];

export function listWork<Transaction>(
  tree: Tree,
  handlers: unknown,
  store: RelayStore<Transaction>,
): Work<Transaction>[] {
  if (!isGroup<Transaction>(handlers)) {
    throw createConfigurationError("A worker needs the handlers of its jobs.");
  }

  const readPart = createPartReader(store);

  return listJobs(tree).map((job) => {
    const { path, part } = job;
    const given = findHandler(handlers, path);

    const handle =
      part === null
        ? given
        : readPart({ path, rules: part.rules }, given)[part.job];

    if (!isHandler<Transaction>(handle)) {
      throw createConfigurationError(
        `Nobody does ${job.name}. Give the worker a handler for it.`,
      );
    }

    return { job, handle };
  });
}
