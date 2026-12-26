import { parseArgs } from "node:util";
import type { Command } from "src/types/internal/Command";
import { readSince } from "src/utils/internal/readSince";
import { readWebhooks } from "src/utils/internal/readWebhooks";

/** After a long outage: asks for all that never came, and looks at everybody. */
export const again: Command = {
  usage: "hooks again [--since <3d>]",
  about:
    "Looks at everybody you follow, and with `--since` asks for events that never came",
  run: async (args, { load }) => {
    const { values } = parseArgs({
      args,
      options: { since: { type: "string" } },
    });

    const since =
      values.since === undefined ? null : readSince(values.since, Date.now());

    const { docks } = readWebhooks(await load());

    const answers = await Promise.all(
      docks.map((dock) => dock.again(since === null ? {} : { since })),
    );

    const ordered = answers.flat();

    const waited = ordered.filter(
      ({ status }) => status === "duplicate",
    ).length;

    const names = docks.flatMap((dock) => Object.entries(dock["~senders"]()));

    const asked = names.flatMap(([name, { spec, events }]) => {
      if (spec.isListed !== true || Object.keys(events).length === 0) {
        return [];
      }

      return [name];
    });

    const lines = ["They look at everybody whom you follow."];

    if (since !== null && asked.length > 0) {
      lines.unshift(
        `Your workers ask ${asked.join(", ")} for what never came since ${since.toISOString()}.`,
      );
    }

    if (since !== null && asked.length === 0) {
      lines.unshift(
        `Nobody can be asked for what never came: ${names.map(([name]) => name).join(", ")} has no list of events, or you listen to none.`,
      );
    }

    const next = ["What your workers find goes to `onReceive`"];

    if (since === null && asked.length > 0) {
      next.unshift(
        `Nobody was asked for what never came. With \`--since 3d\` they ask ${asked.join(", ")}`,
      );
    }

    if (waited > 0) {
      lines.push(`${waited} of these jobs waited already.`);
    }

    return {
      isOk: since === null || asked.length > 0,
      lines,
      next,
      data: {
        asked,
        ordered: ordered.length,
        waited,
        since: since?.toISOString() ?? null,
      },
    };
  },
};
