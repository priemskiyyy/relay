import type { PartTools, SentEvent } from "@priemskiyyy/relay";
import type { DockPlace } from "src/types/internal/DockPlace";
import type { Senders } from "src/types/Senders";
import { createDoor } from "src/utils/internal/createDoor";
import { createInputError } from "src/utils/internal/createInputError";
import { isWanted } from "src/utils/internal/isWanted";
import { writeRequest } from "src/utils/internal/writeRequest";

/** Their side, for tests: writes the event as they would, signs it, and brings it to the door. */
export const createSend =
  (senders: Senders, place: DockPlace) =>
  async <Transaction>(
    tools: PartTools<Transaction>,
    { to, type, data, event }: SentEvent,
  ) => {
    const sender = senders[to];

    if (sender === undefined || !isWanted(sender, type)) {
      throw createInputError(`nobody listens to "${type}" of ${to}.`);
    }

    const now = await tools.now();

    const request = await writeRequest(
      sender,
      { ...event, type, data },
      { url: `http://localhost/${to}`, now },
    );

    const receive = createDoor(tools, { ...place, name: to, sender });
    const { status } = await receive(request, now);

    return status;
  };
