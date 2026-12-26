import { memory } from "src/testing/memory";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { StoreHarness } from "src/types/StoreHarness";

export const createMemoryHarness = async (): Promise<
  StoreHarness<MemoryTransaction>
> => {
  const store = memory();
  const rows = new Set<{ text: string }>();

  return {
    store,
    pass: async (time) => store.advance(time),
    write: async (tx, text) => {
      const row = { text };

      rows.add(row);
      tx.undo.push(() => rows.delete(row));
    },
    written: async () => Array.from(rows, ({ text }) => text),
  };
};
