import type { Calls } from "src/types/Calls";
import type { Handlers } from "src/types/Handlers";

export type SimulationSetup<T, Transaction, World> = {
  /** Makes a new world of fakes. What orders more work takes these jobs, which wait in the simulation. */
  world: (jobs: Calls<T, Transaction>) => World;
  /** The same as on the server. */
  work: (world: World) => Handlers<T, Transaction>;
  /** Who begins the transaction of `finish`. "memory" without it, and then a fake database rolls back with `tx.undo`. With "real" it is the database of your relay, so your own SQL runs in the simulation too. The jobs wait in memory all the same. */
  tx?: "memory" | "real";
};
