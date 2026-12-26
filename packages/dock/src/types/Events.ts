import type { StandardSchema } from "@priemskiyyy/relay";

/**
 * What happens once, each with the fields that you use. Write `satisfies Events`, and not `: Events`, or TypeScript forgets the names, and no handler is missed.
 *
 * @example
 * ```ts
 * const events = {
 *   "invoice.paid": z.object({ id: z.string(), total: z.number() }),
 * } satisfies Events;
 * ```
 */
export type Events = { [type: string]: StandardSchema };
