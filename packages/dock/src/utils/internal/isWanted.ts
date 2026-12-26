import type { Sender } from "src/types/Sender";
import { fitsPattern } from "src/utils/internal/fitsPattern";

/** Whether somebody listens to such an event, or follows what it is about. */
export const isWanted = ({ events, follow }: Sender, type: string) =>
  Object.hasOwn(events, type) ||
  Object.values(follow).some(({ on }) =>
    on.some((pattern) => fitsPattern(pattern, type)),
  );
