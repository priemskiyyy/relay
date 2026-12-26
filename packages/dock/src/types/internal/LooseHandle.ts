/** A handler of the app without its types. It is given only what the schema of the same event has read. */
export type LooseHandle = (...given: unknown[]) => unknown;
