/** What a handler does in one try. */
export type Deed =
  | "done"
  | "saves"
  | "saves and throws"
  | "saves and dies"
  | "throws"
  | "hangs"
  | "dies"
  | "says later"
  | "says fail";

/** One job, and what happens in its tries. A person replays it whenever it was given up before its story is over. */
export type Life = {
  until: "started" | "done" | "forever" | "7d";
  deeds: Deed[];
};
