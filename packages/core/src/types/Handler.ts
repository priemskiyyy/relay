import type { Tools } from "src/types/Tools";

/**
 * Does the work of one job. To return means done, to throw means try again.
 *
 * @example
 * ```ts
 * const countAlbum: Handler<{ album: string }, Transaction> = async ({ album }) => {
 *   await db.count(album);
 * };
 * ```
 */
export type Handler<Input, Transaction, Extra = unknown> = (
  input: Input,
  tools: Tools<Transaction> & Extra,
) => Promise<void>;
