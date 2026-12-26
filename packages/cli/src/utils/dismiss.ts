import { createFailedCommand } from "src/utils/internal/createFailedCommand";

/** `relay dismiss billing.sendInvoice`: shows why jobs of this kind failed for good, and nobody does them any more. */
export const dismiss = createFailedCommand({
  name: "dismiss",
  about:
    "Shows why jobs failed for good, and nobody does them any more: all, one, or those with this text",
  question: "Dismiss them? Nobody can take them again.",
  done: "dismissed",
  counted: "dismissed",
});
