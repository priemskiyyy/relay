import type { Sender } from "src/types/Sender";

/** Whether Dock can ask this one for lost events: its list exists, and somebody wants events. */
export const isSearched = ({ spec, events }: Sender) =>
  spec.isListed === true && Object.keys(events).length > 0;
