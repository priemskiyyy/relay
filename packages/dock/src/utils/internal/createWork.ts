import type { PartTools } from "@priemskiyyy/relay";
import type { DockPlace } from "src/types/internal/DockPlace";
import type { Senders } from "src/types/Senders";
import { createAgainWork } from "src/utils/internal/createAgainWork";
import { createEventWork } from "src/utils/internal/createEventWork";
import { createEveryoneWork } from "src/utils/internal/createEveryoneWork";
import { createLookWork } from "src/utils/internal/createLookWork";
import { createPatience } from "src/utils/internal/createPatience";
import { createSearchWork } from "src/utils/internal/createSearchWork";
import { readHandles } from "src/utils/internal/readHandles";

export const createWork = <Transaction>(
  handlers: unknown,
  part: PartTools<Transaction>,
  { senders, place }: { senders: Senders; place: DockPlace },
) => {
  const handles = readHandles(handlers, senders);
  const hands = { handles, patience: createPatience(part) };

  return {
    "": createEventWork(part, hands),
    follow: createLookWork(hands),
    everyone: createEveryoneWork(part, hands),
    again: createAgainWork(part, { handles, again: place.again }),
    missed: createSearchWork(part, { hands, place }),
  };
};
