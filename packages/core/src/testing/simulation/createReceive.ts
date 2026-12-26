import type { MemoryStore } from "src/types/MemoryStore";
import type { PartRules } from "src/types/PartRules";
import type { Receive } from "src/types/Receive";
import type { Tree } from "src/types/Tree";
import { createPartTools } from "src/utils/internal/createPartTools";
import { isLeaf } from "src/utils/internal/isLeaf";
import { isPart } from "src/utils/internal/isPart";

type Options = {
  event?: { id?: string; at?: Date; [more: string]: unknown };
  times?: number;
};

const createSenders = (
  store: MemoryStore,
  { path, rules }: { path: string[]; rules: PartRules },
) => {
  const tools = createPartTools(store, { path, rules });
  const count = { sent: 0 };

  const send = async (
    { to, type, data }: { to: string; type: string; data: unknown },
    { event = {}, times = 1 }: Options,
  ) => {
    count.sent += 1;

    const {
      id = `${to}-${count.sent}`,
      at = new Date(await store.now()),
      ...more
    } = event;

    const answers: number[] = [];

    for (let time = 0; time < times; time += 1) {
      answers.push(
        await rules.send(tools, { to, type, data, event: { ...more, id, at } }),
      );
    }

    return answers;
  };

  return new Proxy(
    {},
    {
      get: (_, to) => {
        if (typeof to === "symbol") {
          return undefined;
        }

        return (type: string, data: unknown, options: Options = {}) =>
          send({ to, type, data }, options);
      },
    },
  );
};

// Like the calls: a walk over the entries of a tree forgets which part belongs to which name.
export function createReceive<T extends Tree>(
  store: MemoryStore,
  tree: T,
  path?: string[],
): Receive<T>;

export function createReceive(
  store: MemoryStore,
  tree: Tree,
  path: string[] = [],
): unknown {
  return Object.fromEntries(
    Object.entries(tree).flatMap(([key, node]): [string, unknown][] => {
      const here = [...path, key];

      if (!isLeaf(node)) {
        return [[key, createReceive(store, node, here)]];
      }

      if (!isPart(node)) {
        return [];
      }

      return [
        [
          key,
          createSenders(store, { path: here, rules: node["~relay"].rules }),
        ],
      ];
    }),
  );
}
