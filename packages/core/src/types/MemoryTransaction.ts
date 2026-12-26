/**
 * A transaction of the memory store. What is in `undo` runs backwards when it fails, so a fake database of yours can join in. Push to it right after the write, and not before.
 *
 * @example
 * ```ts
 * const save = async (tx: MemoryTransaction, row: Row) => {
 *   rows.push(row);
 *   tx.undo.push(() => rows.splice(rows.indexOf(row), 1));
 * };
 * ```
 */
export type MemoryTransaction = { undo: (() => unknown)[] };
