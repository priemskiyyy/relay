import type { Duration } from "src/types/Duration";
import type { Storable } from "src/types/internal/Storable";
import type { Lane } from "src/types/Lane";
import type { Retry } from "src/types/Retry";
import type { StandardSchema } from "src/types/StandardSchema";
import type { Unique } from "src/types/Unique";
import type { Until } from "src/types/Until";

/**
 * What `job` takes.
 *
 * @example
 * ```ts
 * const definition: JobDefinition<{ album: string }, { album: string }> = {
 *   input: z.object({ album: z.string() }),
 *   timeout: "2m",
 * };
 * ```
 */
export type JobDefinition<Input, Output, Rule extends Until = Until> = {
  /** What an order has to say. It is stored as JSON, and read again before the work starts. */
  input: StandardSchema<Input, Output> & Storable<Input>;
  /** What makes two orders the same job. Without it, every order is a job of its own. */
  unique?: Unique<Output, Rule>;
  lane?: Lane<Output>;
  /** Again 12 times in about 40 minutes, after 1 second at first and 10 minutes at most, if nobody says otherwise. */
  retry?: Partial<Retry>;
  /** How long one try may take. 30 seconds, if nobody says otherwise. */
  timeout?: Duration;
  /** The names it had before, so that what waits under them is not lost. */
  was?: string[];
};
