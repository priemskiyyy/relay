import type { Follow } from "src/types/Follow";

/**
 * All that you keep a copy of, by topic.
 *
 * @example
 * ```ts
 * const topics: Follows = { customer: follow({ on: ["customer.*"], data, id }) };
 * ```
 */
export type Follows = { [topic: string]: Follow };
