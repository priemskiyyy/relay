import type { Ending } from "src/types/Ending";

/**
 * Goes around every try, for traces and metrics. It has to answer what `run` answers.
 *
 * @example
 * ```ts
 * const around: Around = (job, run) => trace(job.name, run);
 * ```
 */
export type Around = (
  job: { name: string; id: string; attempt: number },
  run: () => Promise<Ending>,
) => Promise<Ending>;
