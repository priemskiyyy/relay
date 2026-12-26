import type { Sender } from "@priemskiyyy/dock";
import type { Terminal } from "src/types/internal/Terminal";
import { CommandError } from "src/utils/internal/CommandError";
import { isObject } from "src/utils/internal/isObject";
import { readOne } from "src/utils/internal/readOne";

/** What stands around an event, from a file of its own. Whatever nobody could write there would be lost without a word. */
export const readAround = async (
  file: string,
  {
    sender: { spec },
    type,
    data,
  }: { sender: Sender; type: string; data: unknown },
  terminal: Terminal,
) => {
  const envelope = await readOne(file, terminal);

  if (!isObject(envelope)) {
    throw new CommandError(
      `there is no object in ${file}, and only that has fields.`,
    );
  }

  const event = { id: "1", type, at: new Date(), data, envelope };
  const { json, headers } = spec.write(event);
  const heard = spec.read({ json, headers: new Headers(headers) });

  if (
    heard.length > 0 &&
    heard.every((one) => !Object.hasOwn(one, "envelope"))
  ) {
    throw new CommandError(
      "this sender says nothing around its events: all of it stands in the data. Leave `--envelope` away.",
    );
  }

  return envelope;
};
