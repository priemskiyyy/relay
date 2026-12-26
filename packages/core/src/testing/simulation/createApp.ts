import { createReceive } from "src/testing/simulation/createReceive";
import type { App } from "src/types/App";
import type { Calls } from "src/types/Calls";
import type { MemoryStore } from "src/types/MemoryStore";
import type { Tree } from "src/types/Tree";

export const createApp = <T extends Tree, Transaction, World>(
  tree: T,
  {
    store,
    jobs,
    world,
    run,
  }: {
    store: MemoryStore;
    jobs: Calls<T, Transaction>;
    world: World;
    run: () => Promise<number>;
  },
): App<T, Transaction, World> => ({
  jobs,
  world,
  receive: createReceive(store, tree),
  run,
  advance: (time) => store.advanceTo(time, run),
});
