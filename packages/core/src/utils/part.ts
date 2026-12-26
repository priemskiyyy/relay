import type { Part } from "src/types/Part";
import type { PartRules } from "src/types/PartRules";

/**
 * Puts the jobs of another library among those of an app. For authors of libraries: an app never needs it.
 *
 * A library may build its part around the one of another, such as Dock. `["~relay"].rules` of a part are what `part` was given, and stay so: spread its `jobs`, `open` and `handle` into yours.
 *
 * @example
 * ```ts
 * export const mailbox = (): Part<Shape, Calls, Shape> =>
 *   part({ jobs, open, send, handle, isList });
 * ```
 */
export const part = <Shape, PartCalls extends object, Sends = Shape>(
  rules: PartRules<PartCalls>,
): Part<Shape, PartCalls, Sends> => ({ "~relay": { type: "part", rules } });
