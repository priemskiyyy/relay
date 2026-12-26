import type { Job } from "src/types/Job";
import type { Part } from "src/types/Part";
import type { Schedule } from "src/types/Schedule";

/**
 * All jobs, in groups. A name is its path, like `billing.sendInvoice`, and is stored with every job.
 *
 * @example
 * ```ts
 * const tree: Tree = { billing: { sendInvoice }, photos: { resize } };
 * ```
 */
export type Tree = { [name: string]: Job | Schedule | Part | Tree };
