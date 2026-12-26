import type { Ending } from "src/types/Ending";
import type { StepOrder } from "src/types/internal/StepOrder";

/**
 * One step of a history. All times are milliseconds. `which` counts back from the job that was taken last, also to one that is over, as a late worker would. So a step means the same when others before it are left out.
 *
 * `isKept` says whether the transaction around the step is committed.
 */
export type Step =
  | { kind: "add"; orders: StepOrder[]; isKept: boolean }
  | { kind: "take"; task: string; lease: number; perLane: number | null }
  | { kind: "end"; which: number; ending: Ending; isKept: boolean }
  | { kind: "cancel"; tasks: string[]; key: string; isKept: boolean }
  | { kind: "replay"; task: string; which: number | null }
  | { kind: "dismiss"; task: string; which: number | null }
  | { kind: "rename"; from: string; to: string }
  | { kind: "plan"; task: string; after: number }
  | { kind: "forget"; age: number }
  | { kind: "pass"; time: number };
