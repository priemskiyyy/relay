import type { Note } from "src/types/Note";
import type { Refusal } from "src/types/Refusal";
import { ONE_HOUR } from "src/utils/constants/oneHour";

/** What you can do about a refusal. Whoever finds your address by chance sends no signature, and nobody has to hear of that. */
const ADVICE = {
  "no signature": null,
  "wrong signature":
    "It is not from them, or the secret is not the one of this address, or something in front of Dock has changed the body, such as a body parser. Where you gave an `address` too, look at it letter by letter.",
  "too old": "Is the clock of this machine right?",
  "too large": "If it is one of theirs, give `dock` a bigger `largest`.",
  unreadable:
    "It is no JSON, none that a database takes, or none of their events stands in it.",
} satisfies { [Reason in Refusal]: string | null };

/** Writes to the console what somebody has to do something about. Without a listener, nobody would know. */
export const createLog = () => {
  const told = new Map<string, number>();

  /** Strangers can be refused as often as they like, and they shall not fill your logs. */
  const isNews = (what: string) => {
    const now = Date.now();

    if (now - (told.get(what) ?? 0) < ONE_HOUR) {
      return false;
    }

    told.set(what, now);

    return true;
  };

  return (note: Note) => {
    if (note.answer === "unavailable") {
      console.error(
        `dock: a webhook of ${note.sender} could not be stored, and they were told to send it again. Most do, but GitHub does not.`,
        note.error,
      );
    }

    if (note.answer === "found") {
      console.warn(
        `dock: ${note.sender} never delivered ${note.event.type} ${note.event.id}. Is your address still switched on there?`,
      );
    }

    if (note.answer !== "refused") {
      return;
    }

    const { sender, reason } = note;
    const advice = ADVICE[reason];

    if (advice !== null && isNews(`${sender}: ${reason}`)) {
      console.warn(
        `dock: a webhook of ${sender} was refused: ${reason}. ${advice} The next one is told in an hour.`,
      );
    }
  };
};
