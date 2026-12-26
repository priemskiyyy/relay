import type { Outcome } from "src/types/internal/Outcome";
import { commands } from "src/utils/commands";
import { USAGE } from "src/utils/internal/USAGE";

/** What there is, for whoever asks. */
export const help = async (): Promise<Outcome> => ({
  code: 0,
  said: {
    isOk: true,
    lines: [USAGE],
    data: {
      commands: Array.from(commands.values(), ({ usage, about }) => ({
        usage: `relay ${usage}`,
        about,
      })),
    },
  },
});
