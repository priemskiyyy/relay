import type { Note } from "src/types/Note";

/** A listener that throws is no reason to refuse a webhook, and one that forgets to wait for its promise is none to end the process. */
export const createTell =
  (onReceive: (note: Note) => unknown) => (note: Note) => {
    const hear = async () => {
      await onReceive(note);
    };

    hear().catch((error: unknown) => {
      console.error("dock: onReceive failed.", error);
    });
  };
