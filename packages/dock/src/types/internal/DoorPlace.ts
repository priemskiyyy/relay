import type { DockPlace } from "src/types/internal/DockPlace";
import type { Sender } from "src/types/Sender";

/** Which door it is, and what holds for it. */
export type DoorPlace = Pick<DockPlace, "keep" | "largest" | "tell"> & {
  name: string;
  sender: Sender;
};
