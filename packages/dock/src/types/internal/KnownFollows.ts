import type { Follow } from "src/types/Follow";
import type { PatternOf } from "src/types/PatternOf";

/** Says no to a pattern that fits none of the names. */
export type KnownFollows<F, Name extends string> = {
  [Topic in keyof F]: F[Topic] extends Follow<unknown, infer On>
    ? [On] extends [PatternOf<Name>]
      ? F[Topic]
      : { on: PatternOf<Name>[] }
    : never;
};
