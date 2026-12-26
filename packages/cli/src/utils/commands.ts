import { again } from "src/hooks/again";
import { check } from "src/hooks/check";
import { learn } from "src/hooks/learn";
import { send } from "src/hooks/send";
import { storm } from "src/hooks/storm";
import type { Command } from "src/types/internal/Command";
import { dismiss } from "src/utils/dismiss";
import { doctor } from "src/utils/doctor";
import { replay } from "src/utils/replay";
import { why } from "src/utils/why";

/** Every command, by the words behind `relay`. */
export const commands = new Map<string, Command>(
  Object.entries({
    doctor,
    why,
    replay,
    dismiss,
    "hooks send": send,
    "hooks storm": storm,
    "hooks learn": learn,
    "hooks check": check,
    "hooks again": again,
  }),
);
