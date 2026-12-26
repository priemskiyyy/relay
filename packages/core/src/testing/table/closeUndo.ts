import type { MemoryTransaction } from "src/types/MemoryTransaction";

/** What comes to a transaction that is over is taken back at once, and refused. A fake has written its row by then, and PostgreSQL would not have taken it. */
export const closeUndo = ({ undo }: MemoryTransaction) => {
  Object.defineProperty(undo, "push", {
    value: (...late: MemoryTransaction["undo"]) => {
      for (const takeBack of late) {
        takeBack();
      }

      throw new Error(
        "This transaction is over, so nothing can be written in it any more.",
      );
    },
  });
  Object.freeze(undo);
};
