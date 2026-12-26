import type { Handlers, Part, Tree } from "@priemskiyyy/relay";
import type { EffectHandlers } from "src/types/EffectHandlers";
import type { Given } from "src/types/internal/Given";
import type { LooseEffectHandler } from "src/types/internal/LooseEffectHandler";
import type { LooseEffectList } from "src/types/internal/LooseEffectList";
import { isLeaf } from "src/utils/internal/isLeaf";
import { listNames } from "src/utils/internal/listNames";
import { readMember } from "src/utils/internal/readMember";
import { toHandler } from "src/utils/internal/toHandler";
import { toList } from "src/utils/internal/toList";

const isPart = (node: Tree[string]): node is Part =>
  isLeaf(node) && node["~relay"].type === "part";

const isHandler = <Identifier>(
  value: unknown,
): value is LooseEffectHandler<Identifier> => typeof value === "function";

const isList = (value: unknown): value is LooseEffectList =>
  typeof value === "function";

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

/** The handlers of a part. It says which of them answer with a list. */
const walkPart = <Transaction, Identifier>(
  handlers: unknown,
  {
    path,
    part,
    given,
  }: {
    path: string[];
    part: Part;
    given: Given<Transaction, Identifier>;
  },
): unknown => {
  if (part["~relay"].rules.isList(path) && isList(handlers)) {
    return toList(handlers, given);
  }

  if (isHandler<Identifier>(handlers)) {
    return toHandler(handlers, given);
  }

  if (!isObject(handlers)) {
    return handlers;
  }

  // Only the part knows its names. Whatever else stands there, such as the client that a class keeps, is not looked at before the part asks for it, and it never does.
  return Object.defineProperties(
    {},
    Object.fromEntries(
      listNames(handlers).map((name) => [
        name,
        {
          enumerable: true,
          get: () =>
            walkPart(readMember(handlers, name), {
              path: [...path, name],
              part,
              given,
            }),
        },
      ]),
    ),
  );
};

/** What is no handler and no group stays as it is, so that Relay says what is missing. */
const walk = <Transaction, Identifier>(
  handlers: unknown,
  {
    node,
    given,
  }: {
    node: Tree[string];
    given: Given<Transaction, Identifier>;
  },
): unknown => {
  if (isPart(node)) {
    return walkPart(handlers, { path: [], part: node, given });
  }

  if (isHandler<Identifier>(handlers)) {
    return toHandler(handlers, given);
  }

  if (isLeaf(node) || !isObject(handlers)) {
    return handlers;
  }

  // The names come from the tree, so handlers may be the methods of a class.
  return Object.fromEntries(
    Object.entries(node).map(([name, below]) => [
      name,
      walk(readMember(handlers, name), { node: below, given }),
    ]),
  );
};

// A walk over the entries of a tree forgets which handler belongs to which job. The overload says it again.
export function toHandlers<T extends Tree, Transaction, Identifier>(
  tree: T,
  handlers: EffectHandlers<T, Identifier, unknown>,
  given: Given<Transaction, Identifier>,
): Handlers<T, Transaction>;

export function toHandlers<Transaction, Identifier>(
  tree: Tree,
  handlers: unknown,
  given: Given<Transaction, Identifier>,
): unknown {
  return walk(handlers, { node: tree, given });
}
