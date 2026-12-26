import type { Heard } from "src/types/Heard";
import type { SenderSpec } from "src/types/SenderSpec";
import { toText } from "src/utils/toText";

/** The types ask for a text. A sender of your own that reads it from JSON may have another one. */
const isType = (type: unknown) => typeof type === "string" && type !== "";

/** The events in what they sent. None when one of them has no type, because the others would be stored without it. An empty id is no id, or all events with it would be the same. */
export const readHeard = (
  spec: Pick<SenderSpec, "read">,
  sent: Parameters<SenderSpec["read"]>[0],
): Heard[] => {
  const heard = spec.read(sent);

  if (!heard.every(({ type }) => isType(type))) {
    return [];
  }

  return heard.map((one) => ({ ...one, id: toText(one.id) }));
};
