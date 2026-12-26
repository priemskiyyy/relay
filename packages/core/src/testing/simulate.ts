import { memory } from "src/testing/memory";
import { attackApp } from "src/testing/simulation/attackApp";
import { createApp } from "src/testing/simulation/createApp";
import { createSimulatedStore } from "src/testing/simulation/createSimulatedStore";
import { logTrouble } from "src/testing/simulation/logTrouble";
import type { SimulationSetup } from "src/types/internal/SimulationSetup";
import type { Simulation } from "src/types/Simulation";
import type { Tree } from "src/types/Tree";
import { createCalls } from "src/utils/internal/createCalls";
import { JobWorker } from "src/utils/internal/JobWorker";
import { listWork } from "src/utils/internal/listWork";
import type { Relay } from "src/utils/Relay";

/**
 * Your real work, in a world of fakes. Time moves when you say so, and `attack` lets everything go wrong.
 *
 * @example
 * ```ts
 * const app = simulate(relay, { world, work });
 *
 * await app.jobs.billing.sendInvoice({ order }, { tx: "none" });
 * await app.run();
 *
 * expect(app.world.mail.sent.size).toBe(1);
 * ```
 */
export const simulate = <
  const T extends Tree,
  Transaction,
  World extends object,
>(
  { tree, "~relay": { store: real } }: Relay<T, Transaction>,
  setup: SimulationSetup<T, Transaction, World>,
): Simulation<T, Transaction, World> => {
  const store = memory();
  const mine = createSimulatedStore(store, { tx: setup.tx, real });
  const jobs = createCalls(mine, tree);
  const world = setup.world(jobs);

  const worker = new JobWorker(mine, listWork(tree, setup.work(world), mine), {
    onError: logTrouble,
    ...(setup.tx === "real" && { atOnce: 1 }),
  });

  return {
    ...createApp<T, Transaction, World>(tree, {
      store,
      jobs,
      world,
      run: worker.drain,
    }),
    attack: (attack) => attackApp({ tree, real }, setup, attack),
  };
};
