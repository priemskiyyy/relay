import type { Terminal } from "src/types/internal/Terminal";
import { help } from "src/utils/internal/help";
import { runCommand } from "src/utils/internal/runCommand";

/** What a program reads is one JSON, so nothing is said before it. It cannot be asked either. */
const quiet = (terminal: Terminal): Terminal => ({
  ...terminal,
  say: () => {},
  question: null,
});

/** Does what somebody typed, and answers with the code that the process ends with. */
export const runCli = async (words: string[], terminal: Terminal) => {
  const given = words.filter((word) => word !== "--json");
  const isHelp = given.length === 0 || given.includes("--help");
  const run = isHelp ? help : runCommand;

  if (given.length < words.length) {
    const { code, said } = await run(given, quiet(terminal));
    const { isOk, next = [], data } = said;

    terminal.say(JSON.stringify({ ok: isOk, ...data, next }, null, 2));

    return code;
  }

  const { code, said } = await run(given, terminal);
  const { lines, next = [] } = said;
  const all = [...lines, ...next.map((one) => `-> ${one}`)];

  if (code === 2) {
    terminal.complain(all.join("\n"));

    return code;
  }

  for (const line of all) {
    terminal.say(line);
  }

  return code;
};
