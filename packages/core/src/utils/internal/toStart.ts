import type { Duration } from "src/types/Duration";
import type { Start } from "src/types/Start";
import { createInputError } from "src/utils/internal/createInputError";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";

export const toStart = (
  name: string,
  { at, in: wait }: { at?: Date | undefined; in?: Duration | undefined },
): Start => {
  if (at !== undefined) {
    const time = at.getTime();

    if (Number.isNaN(time)) {
      throw createInputError(name, "`at` is not a date");
    }

    return { kind: "at", time: Math.max(0, time) };
  }

  if (wait !== undefined) {
    return { kind: "in", wait: toMilliseconds(wait) };
  }

  return { kind: "now" };
};
