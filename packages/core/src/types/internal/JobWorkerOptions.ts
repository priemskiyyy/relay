import type { StartTimer } from "src/types/internal/StartTimer";
import type { WorkerOptions } from "src/types/WorkerOptions";

/** In a simulation nobody waits for a timeout, so it brings a timer of its own. `atOnce` is how many jobs `drain` does at once. */
export type JobWorkerOptions = WorkerOptions & {
  startTimer?: StartTimer;
  atOnce?: number;
};
