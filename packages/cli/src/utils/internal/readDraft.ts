import type { Sender } from "@priemskiyyy/dock";
import type { Terminal } from "src/types/internal/Terminal";
import { createCountError } from "src/utils/internal/createCountError";
import { readAround } from "src/utils/internal/readAround";
import { readEvents } from "src/utils/internal/readEvents";
import { readOne } from "src/utils/internal/readOne";

/** What the event says, and what stands around it. The file may have only the first in it, or the whole event as its sender wrote it. `around` is a file for the second, because some senders write it into headers. */
export const readDraft = async (
  { file, around }: { file: string; around: string | undefined },
  {
    sender,
    type,
    terminal,
  }: { sender: Sender; type: string; terminal: Terminal },
) => {
  const sample = await readOne(file, terminal);

  const [first = { data: sample, envelope: undefined }, ...more] = readEvents(
    sender,
    type,
    sample,
  );

  // One request of theirs may have many events in it.
  if (more.length > 0) {
    throw createCountError(more.length + 1, file);
  }

  const { data = sample, envelope } = first;

  if (around === undefined) {
    return { data, envelope };
  }

  return {
    data,
    envelope: await readAround(around, { sender, type, data }, terminal),
  };
};
