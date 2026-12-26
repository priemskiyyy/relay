/** One address at a sender, as its list of addresses shows it. */
export type SwitchedOn = {
  url: string;
  /** The events that go there. */
  names: string[];
  /** Somebody has switched off all of it, or the sender did after too many errors. */
  isOff: boolean;
};
