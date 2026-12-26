import type { Kept } from "@priemskiyyy/relay";

type Taken =
  "Relay and Dock have a call of this name already. Give the sender another one.";

/** Says no to a sender with the name of a call, because one of the two would hide the other. */
export type FreeNames<P> = {
  [Name in keyof P]: Name extends "again" | keyof Kept ? Taken : P[Name];
};
