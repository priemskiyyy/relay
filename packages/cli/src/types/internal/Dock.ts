import type { DockCalls, Senders } from "@priemskiyyy/dock";

/** The calls of a `dock`, with the senders that it was given. */
export type Dock = Pick<DockCalls<object>, "again"> & {
  "~senders": () => Senders;
};
