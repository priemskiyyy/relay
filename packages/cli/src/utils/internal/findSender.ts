import type { Webhooks } from "src/types/internal/Webhooks";
import { CommandError } from "src/utils/internal/CommandError";

/** The sender with this name, in whichever `dock` it is. */
export const findSender = ({ docks }: Webhooks, name: string) => {
  const senders = docks.flatMap((dock) => Object.entries(dock["~senders"]()));
  const [found, other] = senders.filter(([sender]) => sender === name);

  if (found === undefined) {
    const names = senders.map(([sender]) => `  ${sender}`);

    throw new CommandError(
      [`no sender is called "${name}". There are:`, ...names].join("\n"),
    );
  }

  if (other !== undefined) {
    throw new CommandError(`two senders are called "${name}".`);
  }

  const [, sender] = found;

  return sender;
};
