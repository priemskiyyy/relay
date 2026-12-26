import type { LooseHandle } from "src/types/internal/LooseHandle";
import type { Sender } from "src/types/Sender";

/** What the app does for one sender. */
export type SenderHandles = {
  sender: Sender;
  events: Map<string, LooseHandle>;
  topics: Map<string, { look: LooseHandle; everyone: LooseHandle }>;
  /** `null` when nobody asks this one for lost events. */
  missed: LooseHandle | null;
};
