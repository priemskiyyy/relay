import { Console } from "node:console";

/** Loads of apps say something when they start, and a program that reads the answer would stumble over it. So from now on whatever is written to stdout goes to stderr, and only what this gives back still leads there. */
export const takeStdout = () => {
  const { stdout, stderr } = process;
  const write = stdout.write.bind(stdout);

  Object.assign(stdout, { write: stderr.write.bind(stderr) });

  // The `console` of Bun writes past `process.stdout`.
  Object.assign(console, new Console(stderr));

  return write;
};
