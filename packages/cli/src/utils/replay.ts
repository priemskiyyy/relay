import { createFailedCommand } from "src/utils/internal/createFailedCommand";

/** `relay replay billing.sendInvoice`: shows why jobs of this kind failed for good, and takes them again. */
export const replay = createFailedCommand({
  name: "replay",
  about:
    "Shows why jobs failed for good, and takes them again: all, one, or those with this text",
  question: "Take them again?",
  done: "waiting again",
  counted: "again",
});
