type NoSuchEvent =
  "They send no event of this name. Is it newer than this package? Then add it to `names`.";

type Taken = "The handlers have a place of this name already.";

/** Says no to a name that the sender does not have. Such an event would never come, and nobody would notice. */
export type KnownEvents<E, Name extends string> = {
  [Type in keyof E]: Type extends "follow" | "missed"
    ? Taken
    : Type extends Name
      ? unknown
      : NoSuchEvent;
};
