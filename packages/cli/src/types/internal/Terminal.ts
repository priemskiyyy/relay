/** Everything that a command has to do with the world outside. */
export type Terminal = {
  /** A line that was asked for. */
  say: (line: string) => void;
  /** A line about what went wrong. */
  complain: (line: string) => void;
  /** Without anybody who could answer, as in a deploy, it is `null`. */
  question: ((text: string) => Promise<string>) | null;
  /** Imports the `relay.config` of the app. */
  load: () => Promise<unknown>;
};
