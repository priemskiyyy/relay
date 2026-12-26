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
  /** The text of a file, or of what is piped in when it is called `-`. */
  read: (file: string) => Promise<string>;
  /** All addresses that a name leads to on this machine. */
  lookup: (name: string) => Promise<string[]>;
  /** Asks a server on this machine, and nobody between. */
  fetch: (url: string, init: RequestInit) => Promise<Response>;
};
