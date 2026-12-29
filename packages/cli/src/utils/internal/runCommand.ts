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

/** Does what was typed, and never throws. */
export const runCommand = async (
  given: string[],
  terminal: Terminal,
): Promise<Outcome> => {
  const [name = "", ...args] = given;
  const command = commands.get(name);

  // It was here until 0.2.0, and scripts still have it.
  if (name === "hooks") {
    const moved = ["npx", "@priemskiyyy/dock-cli", ...args].join(" ");

    return fail(
      new CommandError(`"hooks" is a command of its own now: ${moved}`),
    );
  }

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
