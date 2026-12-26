import type { Outcome } from "src/types/internal/Outcome";
import type { Terminal } from "src/types/internal/Terminal";
import { commands } from "src/utils/commands";
import { CommandError } from "src/utils/internal/CommandError";
import { toCommandError } from "src/utils/internal/toCommandError";
import { USAGE } from "src/utils/internal/USAGE";

const fail = ({ message, next, data }: CommandError): Outcome => ({
  code: 2,
  said: {
    isOk: false,
    lines: [`relay: ${message}`],
    next,
    data: { error: message, ...data },
  },
});

/** The commands about webhooks have two words, and all others have one. */
const split = (given: string[]) => {
  const words = given[0] === "hooks" ? 2 : 1;

  return { name: given.slice(0, words).join(" "), args: given.slice(words) };
};

/** Does what was typed, and never throws. */
export const runCommand = async (
  given: string[],
  terminal: Terminal,
): Promise<Outcome> => {
  const { name, args } = split(given);
  const command = commands.get(name);

  if (command === undefined) {
    return fail(
      new CommandError(`there is no command "${given.join(" ")}".\n\n${USAGE}`),
    );
  }

  try {
    const said = await command.run(args, terminal);

    return { code: said.isOk ? 0 : 1, said };
  } catch (error) {
    return fail(toCommandError(error, command.usage));
  }
};
