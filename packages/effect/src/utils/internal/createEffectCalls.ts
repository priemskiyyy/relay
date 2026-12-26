import type {
  Call,
  Calls,
  Job,
  Kept,
  Part,
  Schedule,
  Tree,
} from "@priemskiyyy/relay";
import { Effect } from "effect";
import type { Context } from "effect";
import type { EffectCalls } from "src/types/EffectCalls";
import type { ScheduleCall } from "src/types/internal/ScheduleCall";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";
import { createEffectCall } from "src/utils/internal/createEffectCall";
import { createEffectKept } from "src/utils/internal/createEffectKept";
import { isLeaf } from "src/utils/internal/isLeaf";

const isKept = (call: object): call is Kept =>
  "failed" in call && "replay" in call;

const isScheduleCall = (call: object): call is ScheduleCall =>
  isKept(call) && "now" in call;

const isJobCall = <Transaction>(
  call: object,
): call is Call<unknown, true, Transaction> =>
  isKept(call) && typeof call === "function";

const createForeignError = (name: string) =>
  new Error(`The call of ${name} does not belong to this tree.`);

const readCall = (calls: object, name: string) => {
  const call: unknown = Reflect.get(calls, name);

  if (typeof call === "function") {
    return call;
  }

  if (typeof call === "object" && call !== null) {
    return call;
  }

  throw createForeignError(name);
};

const createLeafCall = <Transaction, Identifier>(
  name: string,
  { node, call }: { node: Job | Schedule | Part; call: object },
  tx: Context.Service<Identifier, Transaction>,
) => {
  const { type } = node["~relay"];

  if (type === "job") {
    if (!isJobCall<Transaction>(call)) {
      throw createForeignError(name);
    }

    return createEffectCall(call, tx);
  }

  if (type === "schedule") {
    if (!isScheduleCall(call)) {
      throw createForeignError(name);
    }

    return { now: () => Effect.promise(call.now), ...createEffectKept(call) };
  }

  if (type === "part") {
    if (!isKept(call)) {
      throw createForeignError(name);
    }

    // What a part brings is called by a server, and stays as it is.
    return { ...call, ...createEffectKept(call) };
  }

  return assertUnreachable(type);
};

const walk = <Transaction, Identifier>(
  tree: Tree,
  calls: object,
  tx: Context.Service<Identifier, Transaction>,
): object =>
  Object.fromEntries(
    Object.entries(tree).map(([name, node]): [string, object] => {
      const call = readCall(calls, name);

      if (isLeaf(node)) {
        return [name, createLeafCall(name, { node, call }, tx)];
      }

      return [name, walk(node, call, tx)];
    }),
  );

// A walk over the entries of a tree forgets which call belongs to which job. The overload says it again.
export function createEffectCalls<T extends Tree, Transaction, Identifier>(
  tree: T,
  calls: Calls<T, Transaction>,
  tx: Context.Service<Identifier, Transaction>,
): EffectCalls<T, Identifier>;

export function createEffectCalls<Transaction, Identifier>(
  tree: Tree,
  calls: object,
  tx: Context.Service<Identifier, Transaction>,
): unknown {
  return walk(tree, calls, tx);
}
