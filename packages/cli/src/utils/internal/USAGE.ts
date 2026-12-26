import { commands } from "src/utils/commands";

const LIST = Array.from(
  commands.values(),
  ({ usage, about }) => `relay ${usage}\n    ${about}.`,
);

/** What there is, for somebody who does not know it yet. */
export const USAGE = `${LIST.join("\n\n")}

With \`--json\` each of them answers a program, and never asks it anything. For a file, "-" reads what is piped in.

They ask with the client of your app. Beside your package.json they need a relay.config.ts:

    export { relay } from "./src/relay";
`;
