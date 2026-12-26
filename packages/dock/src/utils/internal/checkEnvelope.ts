import type { Heard } from "src/types/Heard";
import type { Sender } from "src/types/Sender";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";

/** The events of each who asks for what stands around them: your handlers, and whatever you follow. */
const listAsked = ({ envelope, events, follow }: Sender) => {
  const followed = Object.values(follow)
    .filter(({ hasEnvelope }) => hasEnvelope)
    .flatMap(({ on }) => [on]);

  if (envelope === null) {
    return followed;
  }

  return [Object.keys(events), ...followed];
};

/** Whatever stands before a star is a name already. A star alone is none, and Linear would not read it. */
const toType = (pattern: string) => {
  if (pattern === "*") {
    return "event.happened";
  }

  return pattern;
};

/** One event as they would write it. None, when a sender of your own cannot make one up without its data. */
const makeUp = ({ spec }: Sender, type: string): Heard[] => {
  try {
    const { json, headers = {} } = spec.write({
      id: "1",
      type,
      at: new Date(),
      data: {},
    });

    return spec.read({ json, headers: new Headers(headers) });
  } catch {
    return [];
  }
};

/** Some say everything in the data of an event. Who asks them for more would hear of it only when the first job fails. So Dock writes events as they do, and looks whether something is ever read around them. */
export const checkEnvelope = (name: string, sender: Sender) => {
  for (const patterns of listAsked(sender)) {
    const heard = patterns.flatMap((pattern) =>
      makeUp(sender, toType(pattern)),
    );

    // It may be `undefined` in a made up event. What counts is that they have a place for it.
    if (
      heard.length > 0 &&
      heard.every((one) => !Object.hasOwn(one, "envelope"))
    ) {
      throw createConfigurationError(
        `${name} says nothing around its events: all of it stands in the data. Take \`envelope\` away.`,
      );
    }
  }
};
