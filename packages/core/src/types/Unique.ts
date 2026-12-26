import type { Until } from "src/types/Until";

/**
 * What makes two orders the same job, and until when.
 *
 * @example
 * ```ts
 * const unique: Unique<{ order: { id: string } }> = {
 *   by: ({ order }) => order.id,
 *   until: "forever",
 * };
 * ```
 */
export type Unique<Output, Rule extends Until = Until> = {
  by: (input: Output) => string;
  until: Rule;
};
