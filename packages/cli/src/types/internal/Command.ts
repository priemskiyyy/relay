import type { Said } from "src/types/internal/Said";
import type { Terminal } from "src/types/internal/Terminal";

export type Command = {
  /** What stands behind `relay`, with everything that you can say. */
  usage: string;
  /** What it is for, in one line. */
  about: string;
  run: (args: string[], terminal: Terminal) => Promise<Said>;
};
