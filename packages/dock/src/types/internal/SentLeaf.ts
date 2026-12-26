import type { Leaf } from "@priemskiyyy/relay";

/** `never` when the app does not ask, and then a test has nothing to say either. */
type Told<Around> = [Around] extends [never]
  ? unknown
  : undefined extends Around
    ? { envelope?: Around }
    : object extends Around
      ? { envelope?: Around }
      : { envelope: Around };

/** What a test sends as one event. What the app asks to stand around it may only be forgotten when its schema can live without it. */
export type SentLeaf<Data, Around> = Leaf<
  unknown,
  { event: Told<Around> },
  Data
>;
