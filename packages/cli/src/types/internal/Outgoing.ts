import type { Sender } from "@priemskiyyy/dock";

/** An event that goes to your own server. */
export type Outgoing = {
  sender: Sender;
  to: string;
  id: string;
  type: string;
  data: unknown;
  /** `undefined` when the file has only the data. */
  envelope: unknown;
  /** With a signature that is wrong, as a stranger would send it. */
  isForged: boolean;
};
