import type { Command } from "src/types/internal/Command";
import { dismiss } from "src/utils/dismiss";
import { doctor } from "src/utils/doctor";
import { replay } from "src/utils/replay";
import { why } from "src/utils/why";

/** Every command, by the word behind `relay`. */
export const commands = new Map<string, Command>(
  Object.entries({ doctor, why, replay, dismiss }),
);
