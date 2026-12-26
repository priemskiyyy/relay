import { parseArgs } from "node:util";
import type { Command } from "src/types/internal/Command";
import { CommandError } from "src/utils/internal/CommandError";
import { compareEvents } from "src/utils/internal/compareEvents";
import { describeAddress } from "src/utils/internal/describeAddress";
import { findSender } from "src/utils/internal/findSender";
import { listSwitchedOn } from "src/utils/internal/listSwitchedOn";
import { readSamples } from "src/utils/internal/readSamples";
import { readWebhooks } from "src/utils/internal/readWebhooks";

const usage = "hooks check <sender> [file]";

const HOW = [
  "At Stripe: stripe webhook_endpoints list --live | relay hooks check stripe",
  "At GitHub: gh api repos/you/app/hooks | relay hooks check github",
];

/** Compares what you listen to with what the sender has switched on. */
export const check: Command = {
  usage,
  about:
    "Reads what is switched on at the sender, and says what you wait for in vain",
  run: async (args, { load, read }) => {
    const { positionals } = parseArgs({ args, allowPositionals: true });

    const [name, file = "-", ...rest] = positionals;

    if (name === undefined || rest.length > 0) {
      throw new CommandError(`write \`relay ${usage}\`.`, { next: HOW });
    }

    const { events, follow } = findSender(readWebhooks(await load()), name);

    const wanted = [
      ...new Set([
        ...Object.keys(events),
        ...Object.values(follow).flatMap(({ on }) => on),
      ]),
    ];

    const samples = readSamples(await read(file), file);

    const addresses = samples.flatMap((sample) => {
      const address = listSwitchedOn(sample);

      if (address.names.length === 0) {
        return [];
      }

      return [address];
    });

    if (addresses.length === 0) {
      throw new CommandError("no address stands in there.", { next: HOW });
    }

    const checked = addresses.map((address) => compareEvents(wanted, address));

    return {
      isOk: checked.some(
        ({ missing, isOff }) => !isOff && missing.length === 0,
      ),
      lines: checked.flatMap(describeAddress),
      data: { addresses: checked },
    };
  },
};
